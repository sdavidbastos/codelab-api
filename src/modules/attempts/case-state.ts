import type { CaseExecutionState } from '../../generated/prisma/client.js';

/**
 * CaseResult lifecycle (R3). The one TypeScript copy of the transitions PostgreSQL enforces in the
 * trigger function b11_case_identity (last replaced by migration 20261202000200_attempt_transport);
 * test/case-state.spec.ts parses that trigger and the state CHECK and fails if they disagree.
 *
 *   PREPARED → DISPATCHING → QUEUED → RUNNING → COMPLETED
 *                   │           ╰──────────┴──→ ERROR
 *                   ├→ REJECTED | ERROR
 *                   ╰→ DISPATCH_UNCERTAIN → QUEUED | REJECTED   (late original confirmation only)
 *
 * Every write goes through a CASE_MOVES entry as a guarded UPDATE (WHERE state IN from), so a
 * delayed or concurrent writer changes nothing instead of breaking the trigger.
 */
export const CASE_TRANSITIONS = {
  PREPARED: ['DISPATCHING'],
  DISPATCHING: ['QUEUED', 'DISPATCH_UNCERTAIN', 'REJECTED', 'ERROR'],
  DISPATCH_UNCERTAIN: ['QUEUED', 'REJECTED'],
  QUEUED: ['RUNNING', 'COMPLETED', 'ERROR'],
  RUNNING: ['COMPLETED', 'ERROR'],
  COMPLETED: [],
  REJECTED: [],
  ERROR: [],
} as const satisfies Record<CaseExecutionState, readonly CaseExecutionState[]>;

type States = readonly CaseExecutionState[];
const ALL = Object.keys(CASE_TRANSITIONS) as CaseExecutionState[];

/** No way out; the trigger also freezes result and errorCode. */
export const TERMINAL_CASE_STATES: States = ALL.filter(
  (state) => CASE_TRANSITIONS[state].length === 0,
);
/** Holding an executor token, waiting for its verdict: what polling asks about. */
export const POLLABLE_CASE_STATES = ['QUEUED', 'RUNNING'] as const satisfies States;
/** Sent or being sent, not yet decided: a run in progress for the R1 quota and summaries. */
export const IN_FLIGHT_CASE_STATES = [
  'DISPATCHING',
  ...POLLABLE_CASE_STATES,
] as const satisfies States;
/** Operational failures: the run cannot reach a final percentage. */
export const FAILED_CASE_STATES = [
  'DISPATCH_UNCERTAIN',
  'REJECTED',
  'ERROR',
] as const satisfies States;

/** The writes the API performs. `from` becomes the WHERE guard of each UPDATE. */
export const CASE_MOVES = {
  /** B12 claim, in the same transaction for every case of the run. */
  claimDispatch: { from: ['PREPARED'], to: 'DISPATCHING' },
  /** The executor's answer to the POST, possibly late (after the dispatch was marked uncertain). */
  confirmAccepted: { from: ['DISPATCHING', 'DISPATCH_UNCERTAIN'], to: 'QUEUED' },
  confirmRejected: { from: ['DISPATCHING', 'DISPATCH_UNCERTAIN'], to: 'REJECTED' },
  markUncertain: { from: ['DISPATCHING', 'DISPATCH_UNCERTAIN'], to: 'DISPATCH_UNCERTAIN' },
  /** No answer within STALE_DISPATCH_MS: acceptance unknown, never posted again. */
  expireDispatch: { from: ['DISPATCHING'], to: 'DISPATCH_UNCERTAIN' },
  /** Poll results; RUNNING never goes back to QUEUED. */
  start: { from: ['QUEUED'], to: 'RUNNING' },
  complete: { from: POLLABLE_CASE_STATES, to: 'COMPLETED' },
  fail: { from: POLLABLE_CASE_STATES, to: 'ERROR' },
} as const satisfies Record<string, { from: States; to: CaseExecutionState }>;

/** Whether PostgreSQL accepts this change of state (same state: only while not terminal). */
export function canMove(from: CaseExecutionState, to: CaseExecutionState): boolean {
  return from === to
    ? !TERMINAL_CASE_STATES.includes(from)
    : (CASE_TRANSITIONS[from] as States).includes(to);
}

/** Prisma WHERE fragment guarding a move. */
export function movableFrom(move: { from: States }): { in: CaseExecutionState[] } {
  return { in: [...move.from] };
}
