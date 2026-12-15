import type { CaseExecutionState } from '../../generated/prisma/client.js';
import { FAILED_CASE_STATES, IN_FLIGHT_CASE_STATES } from './case-state.js';

export const POLL_INTERVAL_MS = 1000;
export const POLL_LEASE_MS = 15000;
export const STALE_DISPATCH_MS = 30000;

type RunStatusInput = {
  id: string;
  number: number;
  expectedCaseCount: number;
  cases: { state: CaseExecutionState }[];
  transport: { dispatchStartedAt: Date | null; nextPollAt: Date } | null;
};
// Operational summary only. FINISHED means all technical results were saved,
// including wrong answers; scoring and case feedback belong to B13.
export function executionSummary(attemptId: string, run: RunStatusInput, now = Date.now()) {
  const states = run.cases.map((item) => item.state);
  const completeBattery =
    states.length > 0 && states.length <= 20 && states.length === run.expectedCaseCount;
  const canDispatch =
    completeBattery &&
    states.every((state) => state === 'PREPARED') &&
    !run.transport?.dispatchStartedAt;
  const operational = states.some((state) =>
    (FAILED_CASE_STATES as readonly CaseExecutionState[]).includes(state),
  );
  const active = states.some((state) =>
    (IN_FLIGHT_CASE_STATES as readonly CaseExecutionState[]).includes(state),
  );
  const state =
    !completeBattery || operational
      ? 'INCOMPLETE'
      : canDispatch
        ? 'READY'
        : states.every((state) => state === 'COMPLETED')
          ? 'FINISHED'
          : active
            ? 'PROCESSING'
            : 'INCOMPLETE';
  return {
    attemptId,
    run: { id: run.id, number: run.number },
    state,
    canDispatch,
    pollAfterMs: active
      ? Math.max(POLL_INTERVAL_MS, (run.transport?.nextPollAt.getTime() ?? now) - now)
      : null,
  };
}
