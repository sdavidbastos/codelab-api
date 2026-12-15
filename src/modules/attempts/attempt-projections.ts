import type { Prisma } from '../../generated/prisma/client.js';

// No case relation, token, result JSON or private test data enters this read model.
export const attemptSelect = {
  id: true,
  activityId: true,
  questionVersionId: true,
  sourceCode: true,
  createdAt: true,
  runs: { orderBy: { number: 'asc' }, select: { id: true, number: true, createdAt: true } },
} satisfies Prisma.AttemptSelect;

type AttemptReadModel = Prisma.AttemptGetPayload<{ select: typeof attemptSelect }>;
export function projectAttempt(attempt: AttemptReadModel) {
  return {
    id: attempt.id,
    activityId: attempt.activityId,
    questionVersionId: attempt.questionVersionId,
    sourceCode: attempt.sourceCode,
    createdAt: attempt.createdAt,
    currentRun: attempt.runs.at(-1) ?? null,
    runs: attempt.runs.map((run) => ({ id: run.id, number: run.number, createdAt: run.createdAt })),
  };
}
