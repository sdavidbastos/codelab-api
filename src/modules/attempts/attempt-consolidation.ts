import { STALE_DISPATCH_MS } from './attempt-execution-policy.js';
import { IN_FLIGHT_CASE_STATES } from './case-state.js';

// Priority order. NOT_DISPATCHED (R2): registered but never sent to the executor. Dispatch moves
// every case out of PREPARED in one transaction, so a run is either wholly in it or not at all.
export const EVALUATION_CATEGORIES = [
  'OPERATIONAL',
  'NOT_DISPATCHED',
  'PROCESSING',
  'PROGRAM_ERROR',
  'TIME_LIMIT',
  'WRONG_ANSWER',
  'ACCEPTED',
] as const;
export type EvaluationCategory = (typeof EVALUATION_CATEGORIES)[number];
export interface CaseStatus {
  testCaseId: string;
  state: string;
  statusId: unknown;
  updatedAt: Date;
}

// IDs/status only: no private stdin, expected output, diagnostic or token is
// needed to consolidate. The observed time is explicit for deterministic reads.
export function caseCategory(
  item: Omit<CaseStatus, 'testCaseId'> | undefined,
  observedAt: Date,
): EvaluationCategory {
  if (!item) return 'OPERATIONAL';
  if (item.state === 'COMPLETED') {
    const id = item.statusId;
    if (id === 3) return 'ACCEPTED';
    if (id === 4) return 'WRONG_ANSWER';
    if (id === 5) return 'TIME_LIMIT';
    if (typeof id === 'number' && Number.isInteger(id) && ((id >= 6 && id <= 12) || id === 14))
      return 'PROGRAM_ERROR';
    return 'OPERATIONAL';
  }
  if (
    item.state === 'DISPATCHING' &&
    observedAt.getTime() - item.updatedAt.getTime() > STALE_DISPATCH_MS
  )
    return 'OPERATIONAL';
  if (item.state === 'PREPARED') return 'NOT_DISPATCHED';
  return (IN_FLIGHT_CASE_STATES as readonly string[]).includes(item.state)
    ? 'PROCESSING'
    : 'OPERATIONAL';
}

export function consolidateAttempt(
  expectedIds: readonly string[],
  results: readonly CaseStatus[],
  observedAt: Date,
) {
  const expected = new Set(expectedIds);
  const counts = {
    expected: expectedIds.length,
    accepted: 0,
    failed: 0,
    pending: 0,
    operational: 0,
  };
  let categories: EvaluationCategory[];
  if (
    !expected.size ||
    expected.size !== expectedIds.length ||
    expected.size > 20 ||
    results.some((item) => !expected.has(item.testCaseId))
  ) {
    // Invalid manifests fail closed; never shrink the expected denominator.
    counts.operational = counts.expected;
    categories = ['OPERATIONAL'];
  } else {
    categories = expectedIds.map((id) => {
      const matches = results.filter((item) => item.testCaseId === id);
      return caseCategory(matches.length === 1 ? matches[0] : undefined, observedAt);
    });
    for (const category of categories) {
      if (category === 'ACCEPTED') counts.accepted++;
      else if (category === 'PROCESSING' || category === 'NOT_DISPATCHED') counts.pending++;
      else if (category === 'OPERATIONAL') counts.operational++;
      else counts.failed++;
    }
  }
  const category =
    EVALUATION_CATEGORIES.find((value) => categories.includes(value)) ?? 'OPERATIONAL';
  const state =
    category === 'OPERATIONAL'
      ? 'INCOMPLETE'
      : category === 'PROCESSING' || category === 'NOT_DISPATCHED'
        ? 'PENDING'
        : 'COMPLETE';
  return {
    state,
    category,
    counts,
    percentage:
      state === 'COMPLETE' ? Math.round((10000 * counts.accepted) / counts.expected) / 100 : null,
    allAccepted: state === 'COMPLETE' ? counts.accepted === counts.expected : null,
  };
}
export type AttemptConsolidation = ReturnType<typeof consolidateAttempt>;

export function ratio(numerator: number, denominator: number) {
  return {
    numerator,
    denominator,
    percentage: denominator > 0 ? Math.round((10000 * numerator) / denominator) / 100 : null,
  };
}
// A student whose only eligible attempts were never dispatched did not submit code for
// evaluation: counted apart (notDispatched), outside both participation and coverage.
export function participationIndicators(
  categories: readonly (EvaluationCategory | 'NO_SUBMISSION')[],
) {
  const counts = {
    eligible: categories.length,
    submitted: 0,
    noSubmission: 0,
    notDispatched: 0,
    complete: 0,
    pending: 0,
    operational: 0,
    allAccepted: 0,
  };
  const byCategory = {
    NO_SUBMISSION: 0,
    NOT_DISPATCHED: 0,
    OPERATIONAL: 0,
    PROCESSING: 0,
    PROGRAM_ERROR: 0,
    TIME_LIMIT: 0,
    WRONG_ANSWER: 0,
    ACCEPTED: 0,
  };
  for (const category of categories) {
    byCategory[category]++;
    if (category === 'NO_SUBMISSION') counts.noSubmission++;
    else if (category === 'NOT_DISPATCHED') counts.notDispatched++;
    else {
      counts.submitted++;
      if (category === 'PROCESSING') counts.pending++;
      else if (category === 'OPERATIONAL') counts.operational++;
      else {
        counts.complete++;
        if (category === 'ACCEPTED') counts.allAccepted++;
      }
    }
  }
  return {
    counts,
    byCategory,
    participation: ratio(counts.submitted, counts.eligible),
    evaluationCoverage: ratio(counts.complete, counts.submitted),
    approvalAmongEvaluated: ratio(counts.allAccepted, counts.complete),
    approvalAmongParticipants: ratio(counts.allAccepted, counts.submitted),
  };
}
