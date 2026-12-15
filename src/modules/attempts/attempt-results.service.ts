import {
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { SessionUser } from '../auth/auth-http.js';
import { classroomScope } from '../classrooms/classroom-access.js';
import { ClassroomPaginationDto } from '../classrooms/classroom.dto.js';
import { attemptScope } from './attempt-access.js';
import {
  consolidateAttempt,
  participationIndicators,
  type CaseStatus,
} from './attempt-consolidation.js';
import { feedbackMessage, projectCaseFeedback } from './attempt-feedback.js';
import { ActivityProgressDto, TeacherAttemptsDto } from './attempt-results.dto.js';
import { CASE_MOVES } from './case-state.js';

const runMetadata = {
  id: true,
  number: true,
  createdAt: true,
  questionVersionId: true,
} satisfies Prisma.EvaluationRunSelect;
const historySelect = {
  id: true,
  activityId: true,
  questionVersionId: true,
  createdAt: true,
  student: { select: { id: true, name: true } },
  runs: { orderBy: { number: 'desc' }, take: 1, select: runMetadata },
} satisfies Prisma.AttemptSelect;

@Injectable()
export class AttemptResultsService {
  constructor(private readonly prisma: PrismaService) {}

  private async snapshot<T>(
    work: (tx: Prisma.TransactionClient, observedAt: Date) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction((tx) => work(tx, new Date()), {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      });
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível consultar os resultados.', {
        cause: error,
      });
    }
  }

  private async summaries(
    tx: Prisma.TransactionClient,
    runs: readonly { id: string; questionVersionId: string }[],
    observedAt: Date,
  ) {
    const uniqueRuns = [...new Map(runs.map((run) => [run.id, run])).values()];
    if (!uniqueRuns.length) return new Map<string, ReturnType<typeof consolidateAttempt>>();
    const expected = await tx.questionVersionTestCase.findMany({
      where: { questionVersionId: { in: [...new Set(runs.map((run) => run.questionVersionId))] } },
      select: { id: true, questionVersionId: true },
    });
    // Extract ONLY the verdict ID from private JSON; hidden diagnostics are not
    // loaded on summary/history/progress paths, including student requests.
    const statuses = await tx.$queryRaw<(CaseStatus & { runId: string })[]>`
      SELECT "runId", "testCaseId", "state", "updatedAt", "result" -> 'status' -> 'id' AS "statusId"
      FROM "CaseResult" WHERE "runId" IN (${Prisma.join(uniqueRuns.map((run) => Prisma.sql`${run.id}::uuid`))})`;
    const manifests = new Map<string, string[]>();
    for (const item of expected) {
      const ids = manifests.get(item.questionVersionId) ?? [];
      ids.push(item.id);
      manifests.set(item.questionVersionId, ids);
    }
    const byRun = new Map<string, CaseStatus[]>();
    for (const item of statuses) {
      const cases = byRun.get(item.runId) ?? [];
      cases.push(item);
      byRun.set(item.runId, cases);
    }
    return new Map(
      uniqueRuns.map((run) => [
        run.id,
        consolidateAttempt(
          manifests.get(run.questionVersionId) ?? [],
          byRun.get(run.id) ?? [],
          observedAt,
        ),
      ]),
    );
  }

  results(attemptId: string, user: SessionUser, runNumber?: number) {
    return this.snapshot(async (tx, observedAt) => {
      const attempt = await tx.attempt.findFirst({
        where: { id: attemptId, ...attemptScope(user) },
        select: {
          id: true,
          activityId: true,
          questionVersionId: true,
          sourceCode: true,
          createdAt: true,
          activity: {
            select: {
              questionVersion: {
                select: {
                  id: true,
                  number: true,
                  title: true,
                  language: true,
                  comparisonPolicy: true,
                  question: { select: { authorId: true } },
                },
              },
            },
          },
          runs: {
            where: runNumber === undefined ? {} : { number: runNumber },
            orderBy: { number: 'desc' },
            take: 1,
            select: runMetadata,
          },
        },
      });
      if (!attempt) throw new NotFoundException('Tentativa não encontrada.');
      const run = attempt.runs[0];
      if (!run) throw new NotFoundException('Rodada não encontrada.');
      const version = attempt.activity.questionVersion;
      const privateAccess = user.role === 'TEACHER' && version.question.authorId === user.id;
      const cases = await tx.questionVersionTestCase.findMany({
        where: {
          questionVersionId: attempt.questionVersionId,
          ...(privateAccess ? {} : { visibility: 'PUBLIC' }),
        },
        orderBy: { position: 'asc' },
        select: {
          id: true,
          position: true,
          visibility: true,
          stdin: true,
          expectedOutput: true,
          explanation: true,
          results: {
            where: { runId: run.id },
            select: { state: true, result: true, updatedAt: true },
          },
        },
      });
      const summary = (await this.summaries(tx, [run], observedAt)).get(run.id);
      if (!summary) throw new Error('Missing consolidation');
      return {
        attempt: {
          id: attempt.id,
          activityId: attempt.activityId,
          questionVersionId: attempt.questionVersionId,
          sourceCode: attempt.sourceCode,
          createdAt: attempt.createdAt,
        },
        questionVersion: {
          id: version.id,
          number: version.number,
          title: version.title,
          language: version.language,
          comparisonPolicy: version.comparisonPolicy,
        },
        run: { id: run.id, number: run.number, createdAt: run.createdAt },
        observedAt,
        summary,
        feedback: feedbackMessage(summary.category),
        cases: projectCaseFeedback(cases, privateAccess, observedAt),
      };
    });
  }

  ownHistory(activityId: string, query: ClassroomPaginationDto, user: SessionUser) {
    return this.snapshot(async (tx, observedAt) => {
      const activity = await tx.activity.findFirst({
        where: {
          id: activityId,
          status: { in: ['OPEN', 'CLOSED'] },
          classroom: classroomScope(user),
        },
        select: { id: true },
      });
      if (!activity) throw new NotFoundException('Atividade não encontrada.');
      const where = { activityId, ...attemptScope(user) };
      const items = await tx.attempt.findMany({
        where,
        select: historySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      });
      const total = await tx.attempt.count({ where });
      const latest = await tx.attempt.findFirst({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      });
      const summaries = await this.summaries(
        tx,
        items.flatMap((item) => item.runs),
        observedAt,
      );
      return {
        items: items.map((item) => this.historyItem(item, summaries)),
        total,
        page: query.page,
        pageSize: query.pageSize,
        latestAttemptId: latest?.id ?? null,
        observedAt,
      };
    });
  }

  teacherHistory(classroomId: string, query: TeacherAttemptsDto, teacherId: string) {
    return this.snapshot(async (tx, observedAt) => {
      if (
        !(await tx.classroom.findFirst({
          where: { id: classroomId, teacherId },
          select: { id: true },
        }))
      )
        throw new NotFoundException('Turma não encontrada.');
      const where: Prisma.AttemptWhereInput = {
        classroomId,
        activity: { classroom: { teacherId } },
        ...(query.activityId ? { activityId: query.activityId } : {}),
        ...(query.studentId ? { studentId: query.studentId } : {}),
        ...(query.attemptId ? { id: query.attemptId } : {}),
      };
      const items = await tx.attempt.findMany({
        where,
        select: historySelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      });
      const total = await tx.attempt.count({ where });
      const summaries = await this.summaries(
        tx,
        items.flatMap((item) => item.runs),
        observedAt,
      );
      return {
        items: items.map((item) => this.historyItem(item, summaries)),
        total,
        page: query.page,
        pageSize: query.pageSize,
        observedAt,
      };
    });
  }

  private historyItem(
    item: Prisma.AttemptGetPayload<{ select: typeof historySelect }>,
    summaries: Map<string, ReturnType<typeof consolidateAttempt>>,
  ) {
    const run = item.runs[0];
    return {
      id: item.id,
      activityId: item.activityId,
      questionVersionId: item.questionVersionId,
      createdAt: item.createdAt,
      student: { id: item.student.id, name: item.student.name },
      currentRun: run ? { id: run.id, number: run.number, createdAt: run.createdAt } : null,
      summary: run ? (summaries.get(run.id) ?? null) : null,
    };
  }

  progress(activityId: string, query: ActivityProgressDto, teacherId: string) {
    return this.snapshot(async (tx, observedAt) => {
      const activity = await tx.activity.findFirst({
        where: { id: activityId, classroom: { teacherId } },
        select: {
          id: true,
          classroomId: true,
          questionVersionId: true,
          openedAt: true,
          closedAt: true,
        },
      });
      if (!activity) throw new NotFoundException('Atividade não encontrada.');
      const through =
        activity.closedAt && activity.closedAt < observedAt ? activity.closedAt : observedAt;
      const eligible: Prisma.AttemptWhereInput = {
        activityId,
        ...(activity.openedAt
          ? { createdAt: { gte: activity.openedAt, lte: through } }
          : { id: { in: [] } }),
      };
      const enrollmentWhere = {
        classroomId: activity.classroomId,
        revokedAt: null,
        ...(query.studentId ? { studentId: query.studentId } : {}),
      };
      // R2: the latest attempt that reached the executor represents the student. One registered
      // but never dispatched (tab closed between the two requests) must not hide it; it shows
      // only when the student has nothing else, as NOT_DISPATCHED.
      const dispatched: Prisma.AttemptWhereInput = {
        ...eligible,
        runs: {
          some: { cases: { some: { state: { notIn: [...CASE_MOVES.claimDispatch.from] } } } },
        },
      };
      const enrollments = await tx.enrollment.findMany({
        where: enrollmentWhere,
        orderBy: [{ student: { name: 'asc' } }, { studentId: 'asc' }],
        select: {
          id: true,
          student: { select: { id: true, name: true } },
          _count: { select: { attempts: { where: eligible } } },
          attempts: {
            where: dispatched,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 1,
            select: historySelect,
          },
        },
      });
      const undispatchedOnly = enrollments
        .filter((enrollment) => !enrollment.attempts.length && enrollment._count.attempts > 0)
        .map((enrollment) => enrollment.id);
      const fallback = undispatchedOnly.length
        ? await tx.attempt.findMany({
            where: { ...eligible, enrollmentId: { in: undispatchedOnly } },
            distinct: ['enrollmentId'],
            orderBy: [{ enrollmentId: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
            select: { ...historySelect, enrollmentId: true },
          })
        : [];
      const latestOf = new Map(
        enrollments.flatMap((enrollment) =>
          enrollment.attempts.map((item) => [enrollment.id, item] as const),
        ),
      );
      for (const item of fallback) latestOf.set(item.enrollmentId, item);
      const summaries = await this.summaries(
        tx,
        [...latestOf.values()].flatMap((item) => item.runs),
        observedAt,
      );
      const roster = enrollments.map((enrollment) => {
        const attempt = latestOf.get(enrollment.id);
        const latest = attempt ? this.historyItem(attempt, summaries) : null;
        return {
          student: { id: enrollment.student.id, name: enrollment.student.name },
          attemptCount: enrollment._count.attempts,
          latestAttempt: latest,
          category: latest
            ? (latest.summary?.category ?? 'OPERATIONAL')
            : ('NO_SUBMISSION' as const),
        };
      });
      const indicators = participationIndicators(roster.map((item) => item.category));
      const matching = roster.filter((item) => !query.category || item.category === query.category);
      return {
        activityId,
        questionVersionId: activity.questionVersionId,
        observedAt,
        acceptanceWindow: { from: activity.openedAt, through: activity.openedAt ? through : null },
        universe: {
          rule: 'ACTIVE_ENROLLMENTS_AT_OBSERVATION' as const,
          studentId: query.studentId ?? null,
          size: roster.length,
        },
        indicators,
        items: matching.slice((query.page - 1) * query.pageSize, query.page * query.pageSize),
        total: matching.length,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }
}
