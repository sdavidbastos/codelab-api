import {
  executionSummary,
  POLL_INTERVAL_MS,
} from '../src/modules/attempts/attempt-execution-policy.js';
import type { CaseExecutionState } from '../src/generated/prisma/client.js';

describe('B12 operational summary, without scoring or case output', () => {
  const summary = (states: CaseExecutionState[], claimed = false) =>
    executionSummary(
      'attempt',
      {
        id: 'run',
        number: 1,
        expectedCaseCount: states.length,
        cases: states.map((state) => ({ state })),
        transport: claimed
          ? { dispatchStartedAt: new Date(100), nextPollAt: new Date(5000) }
          : null,
      },
      1000,
    );
  it('allows only an unclaimed, nonempty prepared battery to dispatch', () => {
    expect(summary(['PREPARED', 'PREPARED'])).toMatchObject({
      state: 'READY',
      canDispatch: true,
      pollAfterMs: null,
    });
    expect(summary(['PREPARED'], true)).toMatchObject({ state: 'INCOMPLETE', canDispatch: false });
    expect(summary([])).toMatchObject({ state: 'INCOMPLETE', canDispatch: false });
  });
  it.each(['DISPATCHING', 'QUEUED', 'RUNNING'] as const)(
    'keeps %s active without exposing case counts',
    (state) => {
      const response = summary([state], true);
      expect(response).toEqual({
        attemptId: 'attempt',
        run: { id: 'run', number: 1 },
        state: 'PROCESSING',
        canDispatch: false,
        pollAfterMs: 4000,
      });
    },
  );
  it.each(['DISPATCH_UNCERTAIN', 'ERROR', 'REJECTED'] as const)(
    'keeps %s incomplete even alongside valid final results',
    (state) => {
      expect(summary([state, 'COMPLETED'], true)).toMatchObject({
        state: 'INCOMPLETE',
        canDispatch: false,
        pollAfterMs: null,
      });
      expect(summary([state, 'QUEUED'], true)).toMatchObject({
        state: 'INCOMPLETE',
        pollAfterMs: 4000,
      });
    },
  );
  it('reports all technical results as finished without assuming Accepted or assigning a score', () => {
    expect(summary(['COMPLETED', 'COMPLETED'], true)).toEqual({
      attemptId: 'attempt',
      run: { id: 'run', number: 1 },
      state: 'FINISHED',
      canDispatch: false,
      pollAfterMs: null,
    });
  });
  it('keeps missing cases in the expected battery and never reports a partial battery as finished', () => {
    expect(
      executionSummary('a', {
        id: 'r',
        number: 1,
        expectedCaseCount: 2,
        cases: [{ state: 'COMPLETED' }],
        transport: null,
      }),
    ).toMatchObject({ state: 'INCOMPLETE', canDispatch: false });
    expect(
      executionSummary('a', {
        id: 'r',
        number: 1,
        expectedCaseCount: 2,
        cases: [{ state: 'PREPARED' }],
        transport: null,
      }),
    ).toMatchObject({ state: 'INCOMPLETE', canDispatch: false });
  });
  it('applies a minimum polling interval even with an expired lease', () => {
    expect(
      executionSummary(
        'a',
        {
          id: 'r',
          number: 1,
          expectedCaseCount: 1,
          cases: [{ state: 'QUEUED' }],
          transport: { dispatchStartedAt: new Date(1), nextPollAt: new Date(1) },
        },
        10000,
      ).pollAfterMs,
    ).toBe(POLL_INTERVAL_MS);
  });
});
