import type { Prisma } from '../../generated/prisma/client.js';
import { TooManyRequestsException } from '../rate-limit/too-many-requests.exception.js';

export interface AttemptQuota {
  cooldownMs: number;
  inFlightMs: number;
}
// User decision (R1, 15/12): per student and activity, one evaluation run in
// progress and 30 s between new attempts. inFlightMs only bounds how long a run
// nobody polls (closed tab) keeps blocking: 20 cases × 5 s wall time = 100 s
// even on a single executor worker.
export const DEFAULT_ATTEMPT_QUOTA: AttemptQuota = { cooldownMs: 30_000, inFlightMs: 120_000 };
export const ATTEMPT_QUOTA = 'ATTEMPT_QUOTA';
const IN_FLIGHT_STATES = ['DISPATCHING', 'QUEUED', 'RUNNING'] as const;
interface Scope {
  studentId: string;
  activityId: string;
  now: number;
  excludeRunId?: string;
}

/**
 * The per-student lock (R2). Registration (B11) and dispatch (B12) take the Classroom row
 * FOR SHARE, so students of a class no longer queue behind each other, and then this
 * student's Enrollment row FOR NO KEY UPDATE, so two requests of the same student still run
 * one at a time: the quota checks below and requestId replays cannot race. Enrollment
 * changes (B06) lock the Classroom exclusively first, so they never deadlock with this.
 */
export async function lockEnrollment(
  tx: Prisma.TransactionClient,
  where: { id: string } | { classroomId: string; studentId: string },
) {
  const rows =
    'id' in where
      ? await tx.$queryRaw<{ id: string; revokedAt: Date | null }[]>`
        SELECT "id", "revokedAt" FROM "Enrollment" WHERE "id" = ${where.id}::uuid FOR NO KEY UPDATE`
      : await tx.$queryRaw<{ id: string; revokedAt: Date | null }[]>`
        SELECT "id", "revokedAt" FROM "Enrollment"
        WHERE "classroomId" = ${where.classroomId}::uuid AND "studentId" = ${where.studentId}::uuid FOR NO KEY UPDATE`;
  return rows[0] ?? null;
}

// Callers hold this student's Enrollment lock (lockEnrollment), so two concurrent
// requests of the same student cannot both pass.
export async function assertNoRunInFlight(
  tx: Prisma.TransactionClient,
  quota: AttemptQuota,
  scope: Scope,
): Promise<void> {
  if (quota.inFlightMs <= 0) return;
  const running = await tx.evaluationRunTransport.findFirst({
    where: {
      dispatchStartedAt: { gt: new Date(scope.now - quota.inFlightMs) },
      ...(scope.excludeRunId ? { runId: { not: scope.excludeRunId } } : {}),
      run: {
        attempt: { studentId: scope.studentId, activityId: scope.activityId },
        cases: { some: { state: { in: [...IN_FLIGHT_STATES] } } },
      },
    },
    orderBy: { dispatchStartedAt: 'desc' },
    select: { dispatchStartedAt: true },
  });
  if (running?.dispatchStartedAt) {
    throw new TooManyRequestsException(
      'Há uma avaliação sua em andamento nesta atividade. Aguarde o resultado antes de enviar outra.',
      running.dispatchStartedAt.getTime() + quota.inFlightMs - scope.now,
    );
  }
}

// Replays of an accepted requestId never reach this check: they are reads.
export async function assertCooldown(
  tx: Prisma.TransactionClient,
  quota: AttemptQuota,
  scope: Scope,
): Promise<void> {
  if (quota.cooldownMs <= 0) return;
  const latest = await tx.attempt.findFirst({
    where: {
      studentId: scope.studentId,
      activityId: scope.activityId,
      createdAt: { gt: new Date(scope.now - quota.cooldownMs) },
    },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  if (latest) {
    throw new TooManyRequestsException(
      'Aguarde alguns segundos antes de enviar uma nova tentativa.',
      latest.createdAt.getTime() + quota.cooldownMs - scope.now,
    );
  }
}
