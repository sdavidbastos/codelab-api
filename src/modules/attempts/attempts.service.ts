import { BadRequestException, ConflictException, HttpException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { SessionUser } from '../auth/auth-http.js';
import { CreateAttemptDto, validAttemptSource } from './attempt.dto.js';
import { attemptScope } from './attempt-access.js';
import { attemptSelect, projectAttempt } from './attempt-projections.js';
import { ATTEMPT_QUOTA, assertCooldown, assertNoRunInFlight, type AttemptQuota } from './attempt-quota.js';

@Injectable()
export class AttemptsService {
  constructor(private readonly prisma: PrismaService, @Inject(ATTEMPT_QUOTA) private readonly quota: AttemptQuota) {}

  private async safe<T>(work: () => Promise<T>): Promise<T> {
    try { return await work(); }
    catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível acessar as tentativas.', { cause: error });
    }
  }

  create(activityId: string, input: CreateAttemptDto, studentId: string) {
    if (!validAttemptSource(input.sourceCode)) {
      throw new BadRequestException('Código contém texto inválido ou excede o limite permitido.');
    }
    return this.safe(() => this.prisma.$transaction(async tx => {
      // Same first lock as enrollment changes (B06). Recheck membership AFTER
      // acquiring it, because a revocation may have committed while we waited.
      const classrooms = await tx.$queryRaw<{ id: string }[]>`
        SELECT c."id" FROM "Classroom" c JOIN "Activity" a ON a."classroomId" = c."id"
        WHERE a."id" = ${activityId}::uuid AND EXISTS (
          SELECT 1 FROM "Enrollment" e WHERE e."classroomId" = c."id"
          AND e."studentId" = ${studentId}::uuid AND e."revokedAt" IS NULL
        ) FOR UPDATE OF c`;
      if (!classrooms.length) throw new NotFoundException('Atividade não encontrada.');
      const classroomId = classrooms[0].id;
      const enrollment = await tx.enrollment.findUnique({
        where: { classroomId_studentId: { classroomId, studentId } }, select: { id: true, revokedAt: true },
      });
      if (!enrollment || enrollment.revokedAt) throw new NotFoundException('Atividade não encontrada.');
      // Closing B09 locks this same activity, without ever waiting on Classroom.
      await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${activityId}::uuid FOR UPDATE`;
      const activity = await tx.activity.findUniqueOrThrow({ where: { id: activityId },
        select: { status: true, openedAt: true, questionVersionId: true } });
      if (activity.status === 'DRAFT') throw new NotFoundException('Atividade não encontrada.');
      const existing = await tx.attempt.findUnique({
        where: { studentId_activityId_requestId: { studentId, activityId, requestId: input.requestId } }, select: attemptSelect,
      });
      if (existing) {
        if (existing.sourceCode !== input.sourceCode) throw new ConflictException('Identificador já utilizado para outro código.');
        // A replay after closing is a read of an accepted attempt, never a new run.
        return projectAttempt(existing);
      }
      if (activity.status !== 'OPEN') throw new ConflictException('A atividade está encerrada para novas tentativas.');
      const now = Date.now();
      await assertNoRunInFlight(tx, this.quota, { studentId, activityId, now });
      await assertCooldown(tx, this.quota, { studentId, activityId, now });
      const testCases = await tx.questionVersionTestCase.findMany({
        where: { questionVersionId: activity.questionVersionId }, select: { id: true }, orderBy: { position: 'asc' },
      });
      if (!testCases.length || testCases.length > 20) throw new ConflictException('Bateria da versão indisponível.');
      const attempt = await tx.attempt.create({ data: {
        activityId, classroomId, questionVersionId: activity.questionVersionId, studentId, enrollmentId: enrollment.id,
        requestId: input.requestId, sourceCode: input.sourceCode,
        // PostgreSQL now() is the transaction START, possibly before waiting for
        // opening/enrollment locks. Record actual acceptance after validation.
        createdAt: new Date(Math.max(now, activity.openedAt?.getTime() ?? 0)),
        runs: { create: { number: 1,
          cases: { create: testCases.map(testCase => ({ testCaseId: testCase.id, state: 'PREPARED' })) },
        } },
      }, select: attemptSelect });
      return projectAttempt(attempt);
    }));
  }

  get(id: string, user: SessionUser) {
    return this.safe(async () => {
      const attempt = await this.prisma.attempt.findFirst({ where: { id, ...attemptScope(user) }, select: attemptSelect });
      if (!attempt) throw new NotFoundException('Tentativa não encontrada.');
      return projectAttempt(attempt);
    });
  }
}
