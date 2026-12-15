import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma, type CaseExecutionState } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type {
  BatchPollResult,
  BatchSubmission,
  DispatchResult,
} from '../../integrations/judge0/judge0.port.js';
import type { SessionUser } from '../auth/auth-http.js';
import { attemptScope } from './attempt-access.js';
import { POLL_INTERVAL_MS, POLL_LEASE_MS, STALE_DISPATCH_MS } from './attempt-execution-policy.js';
import { CASE_MOVES, POLLABLE_CASE_STATES, movableFrom } from './case-state.js';
import {
  ATTEMPT_QUOTA,
  assertNoRunInFlight,
  lockEnrollment,
  type AttemptQuota,
} from './attempt-quota.js';

const runSelect = {
  id: true,
  number: true,
  cases: { select: { state: true } },
  attempt: {
    select: {
      activity: {
        select: { questionVersion: { select: { _count: { select: { testCases: true } } } } },
      },
    },
  },
  transport: { select: { dispatchStartedAt: true, nextPollAt: true } },
} satisfies Prisma.EvaluationRunSelect;
export interface DispatchPlan {
  runId: string;
  items: BatchSubmission[];
}

@Injectable()
export class AttemptExecutionStore {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ATTEMPT_QUOTA) private readonly quota: AttemptQuota,
  ) {}

  async read(attemptId: string, user: SessionUser) {
    const attempt = await this.prisma.attempt.findFirst({
      where: { id: attemptId, ...attemptScope(user) },
      select: { id: true, runs: { take: 1, orderBy: { number: 'desc' }, select: runSelect } },
    });
    if (!attempt) throw new NotFoundException('Tentativa não encontrada.');
    const run = attempt.runs[0];
    if (!run) throw new ConflictException('Rodada indisponível.');
    return { ...run, expectedCaseCount: run.attempt.activity.questionVersion._count.testCases };
  }

  async claimDispatch(
    attemptId: string,
    user: SessionUser,
    metadata: { languageId: number; version: string },
  ): Promise<DispatchPlan | null> {
    return this.prisma.$transaction(async (tx) => {
      // Same lock order as registration (see lockEnrollment). No network while held.
      const rows = await tx.$queryRaw<{ id: string; enrollmentId: string }[]>`
        SELECT c."id", a."enrollmentId" FROM "Classroom" c JOIN "Attempt" a ON a."classroomId" = c."id"
        JOIN "Enrollment" e ON e."id" = a."enrollmentId"
        WHERE a."id" = ${attemptId}::uuid AND a."studentId" = ${user.id}::uuid
          AND e."revokedAt" IS NULL FOR SHARE OF c`;
      if (!rows.length) throw new NotFoundException('Tentativa não encontrada.');
      const enrollment = await lockEnrollment(tx, { id: rows[0].enrollmentId });
      if (!enrollment || enrollment.revokedAt)
        throw new NotFoundException('Tentativa não encontrada.');
      const attempt = await tx.attempt.findFirst({
        where: { id: attemptId, ...attemptScope(user) },
        select: {
          id: true,
          activityId: true,
          runs: { take: 1, orderBy: { number: 'desc' }, select: { id: true } },
        },
      });
      if (!attempt) throw new NotFoundException('Tentativa não encontrada.');
      const runId = attempt.runs[0]?.id;
      if (!runId) throw new ConflictException('Rodada indisponível.');
      await tx.$queryRaw`SELECT "id" FROM "EvaluationRun" WHERE "id" = ${runId}::uuid FOR UPDATE`;
      const run = await tx.evaluationRun.findUniqueOrThrow({
        where: { id: runId },
        select: {
          transport: true,
          attempt: {
            select: {
              sourceCode: true,
              activity: {
                select: {
                  questionVersion: {
                    select: {
                      language: true,
                      cpuTimeLimitSeconds: true,
                      wallTimeLimitSeconds: true,
                      memoryLimitKb: true,
                      _count: { select: { testCases: true } },
                    },
                  },
                },
              },
            },
          },
          cases: {
            orderBy: { id: 'asc' },
            select: {
              id: true,
              state: true,
              testCase: { select: { stdin: true, expectedOutput: true } },
            },
          },
        },
      });
      if (run.transport?.dispatchStartedAt || run.cases.some((item) => item.state !== 'PREPARED'))
        return null;
      // An older READY attempt may be dispatched later: still one run at a time.
      await assertNoRunInFlight(tx, this.quota, {
        studentId: user.id,
        activityId: attempt.activityId,
        now: Date.now(),
        excludeRunId: runId,
      });
      const version = run.attempt.activity.questionVersion;
      if (
        version.language !== 'python3' ||
        !run.cases.length ||
        run.cases.length > 20 ||
        run.cases.length !== version._count.testCases
      ) {
        throw new ConflictException('Bateria da rodada indisponível.');
      }
      const startedAt = new Date();
      await tx.evaluationRunTransport.upsert({
        where: { runId },
        create: {
          runId,
          dispatchStartedAt: startedAt,
          languageId: metadata.languageId,
          executorVersion: metadata.version,
        },
        update: {
          dispatchStartedAt: startedAt,
          languageId: metadata.languageId,
          executorVersion: metadata.version,
        },
      });
      const move = CASE_MOVES.claimDispatch;
      const changed = await tx.caseResult.updateMany({
        where: { runId, state: movableFrom(move) },
        data: { state: move.to },
      });
      if (changed.count !== run.cases.length)
        throw new ConflictException('A rodada já iniciou o envio.');
      return {
        runId,
        items: run.cases.map((item) => ({
          id: item.id,
          submission: {
            sourceCode: run.attempt.sourceCode,
            stdin: item.testCase.stdin,
            expectedOutput: item.testCase.expectedOutput,
            languageId: metadata.languageId,
            limits: {
              cpuTimeLimitSeconds: version.cpuTimeLimitSeconds,
              wallTimeLimitSeconds: version.wallTimeLimitSeconds,
              memoryLimitKb: version.memoryLimitKb,
            },
          },
        })),
      };
    });
  }

  async saveDispatch(runId: string, caseId: string, outcome: DispatchResult) {
    const where = (move: { from: readonly CaseExecutionState[] }): Prisma.CaseResultWhereInput => ({
      id: caseId,
      runId,
      state: movableFrom(move),
      judgeToken: null,
    });
    const [move, data] =
      outcome.kind === 'submitted'
        ? ([CASE_MOVES.confirmAccepted, { judgeToken: outcome.token, errorCode: null }] as const)
        : outcome.kind === 'rejected'
          ? ([CASE_MOVES.confirmRejected, { errorCode: 'EXECUTOR_REJECTED' }] as const)
          : ([CASE_MOVES.markUncertain, { errorCode: 'DISPATCH_UNCERTAIN' }] as const);
    try {
      await this.prisma.caseResult.updateMany({
        where: where(move),
        data: { state: move.to, ...data },
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // A token already attached elsewhere never moves between cases/runs.
        const uncertain = CASE_MOVES.markUncertain;
        await this.prisma.caseResult.updateMany({
          where: where(uncertain),
          data: { state: uncertain.to, errorCode: 'TOKEN_CONFLICT' },
        });
        return;
      }
      throw error;
    }
  }

  async expireDispatch(runId: string) {
    const move = CASE_MOVES.expireDispatch;
    await this.prisma.caseResult.updateMany({
      where: {
        runId,
        state: movableFrom(move),
        updatedAt: { lt: new Date(Date.now() - STALE_DISPATCH_MS) },
      },
      data: { state: move.to, errorCode: 'DISPATCH_UNCERTAIN' },
    });
  }

  // R2 reconciler: every stale dispatch at once (the per-run expireDispatch, without a run).
  async expireStaleDispatches(now = new Date()) {
    const move = CASE_MOVES.expireDispatch;
    await this.prisma.caseResult.updateMany({
      where: {
        state: movableFrom(move),
        updatedAt: { lt: new Date(now.getTime() - STALE_DISPATCH_MS) },
      },
      data: { state: move.to, errorCode: 'DISPATCH_UNCERTAIN' },
    });
  }

  // R2 reconciler: runs waiting on the executor whose polling slot is free, the longest-waiting
  // first (no transport row yet counts as due). IDs only; claimPoll still decides under its lease.
  async dueRuns(limit: number, now = new Date()): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ runId: string }[]>`
      SELECT c."runId" FROM "CaseResult" c LEFT JOIN "EvaluationRunTransport" t ON t."runId" = c."runId"
      WHERE c."state"::text = ANY(${[...POLLABLE_CASE_STATES]}::text[]) AND c."judgeToken" IS NOT NULL
        AND (t."runId" IS NULL OR t."nextPollAt" <= ${now})
      GROUP BY c."runId", t."nextPollAt" ORDER BY t."nextPollAt" ASC NULLS FIRST, c."runId" LIMIT ${limit}`;
    return rows.map((row) => row.runId);
  }

  async claimPoll(runId: string) {
    return this.prisma.$transaction(async (tx) => {
      const items = await tx.caseResult.findMany({
        where: { runId, state: { in: [...POLLABLE_CASE_STATES] }, judgeToken: { not: null } },
        select: { id: true, judgeToken: true },
      });
      if (!items.length) return null;
      if (items.length > 20) throw new ConflictException('Bateria da rodada indisponível.');
      // Lazy initialization supports pre-B12 runs. Dispatch metadata is never reset. ON CONFLICT
      // DO NOTHING: concurrent polls of the same run (another tab, the reconciler) never collide.
      await tx.evaluationRunTransport.createMany({ data: [{ runId }], skipDuplicates: true });
      const leaseId = randomUUID();
      const now = new Date();
      const claimed = await tx.evaluationRunTransport.updateMany({
        where: { runId, nextPollAt: { lte: now } },
        data: { nextPollAt: new Date(now.getTime() + POLL_LEASE_MS), pollLeaseId: leaseId },
      });
      if (!claimed.count) return null;
      return {
        runId,
        leaseId,
        items: items.flatMap((item) =>
          item.judgeToken ? [{ id: item.id, token: item.judgeToken }] : [],
        ),
      };
    });
  }

  async savePoll(runId: string, items: readonly BatchPollResult[]) {
    // One bounded transaction for DB updates only. Conditional writes protect
    // terminal results and avoid RUNNING -> QUEUED under delayed responses.
    await this.prisma.$transaction(async (tx) => {
      for (const item of items) {
        const where = { id: item.id, runId, judgeToken: item.token };
        const { start, complete, fail } = CASE_MOVES;
        switch (item.outcome.kind) {
          case 'running':
            await tx.caseResult.updateMany({
              where: { ...where, state: movableFrom(start) },
              data: { state: start.to },
            });
            break;
          case 'completed':
            await tx.caseResult.updateMany({
              where: { ...where, state: movableFrom(complete) },
              data: { state: complete.to, result: item.outcome.result, errorCode: null },
            });
            break;
          case 'error':
            await tx.caseResult.updateMany({
              where: { ...where, state: movableFrom(fail) },
              data: { state: fail.to, errorCode: 'EXECUTOR_ERROR' },
            });
            break;
          // queued/unavailable keep existing state/token and remain consultable.
        }
      }
    });
  }

  async releasePoll(runId: string, leaseId: string) {
    await this.prisma.evaluationRunTransport.updateMany({
      where: { runId, pollLeaseId: leaseId },
      data: { nextPollAt: new Date(Date.now() + POLL_INTERVAL_MS), pollLeaseId: null },
    });
  }
}
