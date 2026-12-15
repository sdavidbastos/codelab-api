import type { Prisma } from '../../generated/prisma/client.js';
import { TooManyRequestsException } from '../rate-limit/too-many-requests.exception.js';

export interface AttemptQuota { cooldownMs: number; inFlightMs: number }
// User decision (R1, 15/12): per student and activity, one evaluation run in
// progress and 30 s between new attempts. inFlightMs only bounds how long a run
// nobody polls (closed tab) keeps blocking: 20 cases × 5 s wall time = 100 s
// even on a single executor worker.
export const DEFAULT_ATTEMPT_QUOTA: AttemptQuota = { cooldownMs: 30_000, inFlightMs: 120_000 };
export const ATTEMPT_QUOTA = 'ATTEMPT_QUOTA';
const IN_FLIGHT_STATES = ['DISPATCHING', 'QUEUED', 'RUNNING'] as const;
interface Scope { studentId: string; activityId: string; now: number; excludeRunId?: string }

// Callers hold the Classroom row lock shared by registration (B11) and dispatch
// (B12), so two concurrent requests of the same student cannot both pass.
export async function assertNoRunInFlight(tx: Prisma.TransactionClient, quota: AttemptQuota, scope: Scope): Promise<void> {
  if (quota.inFlightMs <= 0) return;
  const running = await tx.evaluationRunTransport.findFirst({ where: {
    dispatchStartedAt: { gt: new Date(scope.now - quota.inFlightMs) },
    ...(scope.excludeRunId ? { runId: { not: scope.excludeRunId } } : {}),
    run: { attempt: { studentId: scope.studentId, activityId: scope.activityId },
      cases: { some: { state: { in: [...IN_FLIGHT_STATES] } } } },
  }, orderBy: { dispatchStartedAt: 'desc' }, select: { dispatchStartedAt: true } });
  if (running?.dispatchStartedAt) {
    throw new TooManyRequestsException('Há uma avaliação sua em andamento nesta atividade. Aguarde o resultado antes de enviar outra.',
      running.dispatchStartedAt.getTime() + quota.inFlightMs - scope.now);
  }
}

// Replays of an accepted requestId never reach this check: they are reads.
export async function assertCooldown(tx: Prisma.TransactionClient, quota: AttemptQuota, scope: Scope): Promise<void> {
  if (quota.cooldownMs <= 0) return;
  const latest = await tx.attempt.findFirst({ where: { studentId: scope.studentId, activityId: scope.activityId,
    createdAt: { gt: new Date(scope.now - quota.cooldownMs) } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
  if (latest) {
    throw new TooManyRequestsException('Aguarde alguns segundos antes de enviar uma nova tentativa.',
      latest.createdAt.getTime() + quota.cooldownMs - scope.now);
  }
}
