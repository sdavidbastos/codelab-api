import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { SessionUser } from '../auth/auth-http.js';
import { CreateAttemptDto, validAttemptSource } from './attempt.dto.js';
import { attemptScope } from './attempt-access.js';
import { attemptSelect, projectAttempt } from './attempt-projections.js';
import {
  ATTEMPT_QUOTA,
  assertCooldown,
  assertNoRunInFlight,
  lockEnrollment,
  type AttemptQuota,
} from './attempt-quota.js';

@Injectable()
export class AttemptsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ATTEMPT_QUOTA) private readonly quota: AttemptQuota,
  ) {}

  private async safe<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível acessar as tentativas.', {
        cause: error,
      });
    }
  }

  create(activityId: string, input: CreateAttemptDto, studentId: string) {
    if (!validAttemptSource(input.sourceCode)) {
      throw new BadRequestException('Código contém texto inválido ou excede o limite permitido.');
    }
    return this.safe(async () => {
      try {
        return await this.register(activityId, input, studentId);
      } catch (error: unknown) {
        // Defensive: an identical request committed first despite the per-student lock.
        // Running again turns it into the usual replay (or 409), never a 503.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
          return this.register(activityId, input, studentId);
        throw error;
      }
    });
  }

  private register(activityId: string, input: CreateAttemptDto, studentId: string) {
    return this.prisma.$transaction(async (tx) => {
      // R2 lock order: Classroom (shared) -> this student's Enrollment -> Activity (shared).
      // Students no longer wait for each other. Enrollment changes (B06) still take the
      // Classroom exclusively and so wait for us (and we for them); closing (B09) takes the
      // Activity exclusively without waiting on Classroom.
      const classrooms = await tx.$queryRaw<{ id: string }[]>`
        SELECT c."id" FROM "Classroom" c JOIN "Activity" a ON a."classroomId" = c."id"
        WHERE a."id" = ${activityId}::uuid AND EXISTS (
          SELECT 1 FROM "Enrollment" e WHERE e."classroomId" = c."id"
          AND e."studentId" = ${studentId}::uuid AND e."revokedAt" IS NULL
        ) FOR SHARE OF c`;
      if (!classrooms.length) throw new NotFoundException('Atividade não encontrada.');
      const classroomId = classrooms[0].id;
      // Serializes this student's own requests (requestId replays, R1 quota). Read after the
      // Classroom lock, so a revocation committed while we waited is seen here.
      const enrollment = await lockEnrollment(tx, { classroomId, studentId });
      if (!enrollment || enrollment.revokedAt)
        throw new NotFoundException('Atividade não encontrada.');
      await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${activityId}::uuid FOR SHARE`;
      const activity = await tx.activity.findUniqueOrThrow({
        where: { id: activityId },
        select: { status: true, openedAt: true, questionVersionId: true },
      });
      if (activity.status === 'DRAFT') throw new NotFoundException('Atividade não encontrada.');
      const existing = await tx.attempt.findUnique({
        where: {
          studentId_activityId_requestId: { studentId, activityId, requestId: input.requestId },
        },
        select: attemptSelect,
      });
      if (existing) {
        if (existing.sourceCode !== input.sourceCode)
          throw new ConflictException('Identificador já utilizado para outro código.');
        // A replay after closing is a read of an accepted attempt, never a new run.
        return projectAttempt(existing);
      }
      if (activity.status !== 'OPEN')
        throw new ConflictException('A atividade está encerrada para novas tentativas.');
      const now = Date.now();
      await assertNoRunInFlight(tx, this.quota, { studentId, activityId, now });
      await assertCooldown(tx, this.quota, { studentId, activityId, now });
      const testCases = await tx.questionVersionTestCase.findMany({
        where: { questionVersionId: activity.questionVersionId },
        select: { id: true },
        orderBy: { position: 'asc' },
      });
      if (!testCases.length || testCases.length > 20)
        throw new ConflictException('Bateria da versão indisponível.');
      const attempt = await tx.attempt.create({
        data: {
          activityId,
          classroomId,
          questionVersionId: activity.questionVersionId,
          studentId,
          enrollmentId: enrollment.id,
          requestId: input.requestId,
          sourceCode: input.sourceCode,
          // PostgreSQL now() is the transaction START, possibly before waiting for
          // opening/enrollment locks. Record actual acceptance after validation.
          createdAt: new Date(Math.max(now, activity.openedAt?.getTime() ?? 0)),
          runs: {
            create: {
              number: 1,
              cases: {
                create: testCases.map((testCase) => ({
                  testCaseId: testCase.id,
                  state: 'PREPARED',
                })),
              },
            },
          },
        },
        select: attemptSelect,
      });
      return projectAttempt(attempt);
    });
  }

  get(id: string, user: SessionUser) {
    return this.safe(async () => {
      const attempt = await this.prisma.attempt.findFirst({
        where: { id, ...attemptScope(user) },
        select: attemptSelect,
      });
      if (!attempt) throw new NotFoundException('Tentativa não encontrada.');
      return projectAttempt(attempt);
    });
  }
}
