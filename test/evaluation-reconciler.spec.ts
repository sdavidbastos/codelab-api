import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AttemptExecutionService } from '../src/modules/attempts/attempt-execution.service.js';
import { AttemptExecutionStore } from '../src/modules/attempts/attempt-execution.store.js';
import {
  EvaluationReconciler,
  RECONCILER_BATCH_RUNS,
} from '../src/modules/attempts/evaluation-reconciler.js';

function build(
  intervalMs: number,
  dueRuns: string[] | Error,
  refresh: (runId: string) => Promise<boolean>,
) {
  const store = {
    expireStaleDispatches: jest.fn(async () => undefined),
    dueRuns: jest.fn(async (_limit: number) => {
      if (dueRuns instanceof Error) throw dueRuns;
      return dueRuns;
    }),
  };
  const execution = { refreshRun: jest.fn(refresh) };
  const reconciler = new EvaluationReconciler(
    new ConfigService({ EVALUATION_RECONCILER_MS: intervalMs }),
    store as unknown as AttemptExecutionStore,
    execution as unknown as AttemptExecutionService,
  );
  return { reconciler, store, execution };
}

describe('R2 evaluation reconciler', () => {
  let warnings: string[];
  beforeEach(() => {
    warnings = [];
    jest.spyOn(Logger.prototype, 'warn').mockImplementation((message: unknown) => {
      warnings.push(String(message));
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('expires stale dispatches, then refreshes due runs one at a time in the order given', async () => {
    const order: string[] = [];
    const { reconciler, store, execution } = build(0, ['a', 'b', 'c'], async (runId) => {
      order.push(runId);
      return runId !== 'b';
    });
    await expect(reconciler.tick()).resolves.toEqual({ due: 3, refreshed: 2, failed: 0 });
    expect(store.expireStaleDispatches).toHaveBeenCalledTimes(1);
    expect(store.dueRuns).toHaveBeenCalledWith(RECONCILER_BATCH_RUNS);
    expect(order).toEqual(['a', 'b', 'c']);
    expect(execution.refreshRun).toHaveBeenCalledTimes(3);
    expect(warnings).toEqual([]);
  });

  it('never throws: a failing run does not block the others and one line names only class and code', async () => {
    const failure = Object.assign(new Error('SELECT "sourceCode" secret-value'), { code: 'P1001' });
    const { reconciler } = build(0, ['a', 'b', 'c'], async (runId) => {
      if (runId !== 'c') throw failure;
      return true;
    });
    await expect(reconciler.tick()).resolves.toEqual({ due: 3, refreshed: 1, failed: 2 });
    expect(warnings).toHaveLength(1);
    expect(JSON.parse(warnings[0])).toEqual({
      event: 'reconciler_failed',
      due: 3,
      failed: 2,
      error: 'Error',
      code: 'P1001',
    });
    expect(warnings[0]).not.toContain('secret-value');
  });

  it('survives an unavailable database before any run', async () => {
    const { reconciler, execution } = build(0, new Error('connection refused'), async () => true);
    await expect(reconciler.tick()).resolves.toEqual({ due: 0, refreshed: 0, failed: 1 });
    expect(execution.refreshRun).not.toHaveBeenCalled();
    expect(warnings).toHaveLength(1);
  });

  it('starts no timer when disabled (EVALUATION_RECONCILER_MS=0)', async () => {
    jest.useFakeTimers();
    const { reconciler, store } = build(0, [], async () => true);
    reconciler.start();
    expect(jest.getTimerCount()).toBe(0);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(store.dueRuns).not.toHaveBeenCalled();
  });

  it('runs every interval without overlapping passes, returns sooner after a full batch, and stops on shutdown', async () => {
    jest.useFakeTimers();
    const full = Array.from({ length: RECONCILER_BATCH_RUNS }, (_item, index) => `run-${index}`);
    let batches = [full, [] as string[]];
    const { reconciler, store } = build(5000, [], async () => true);
    store.dueRuns.mockImplementation(async () => batches.shift() ?? []);
    reconciler.start();
    reconciler.start(); // idempotent
    expect(jest.getTimerCount()).toBe(1);
    await jest.advanceTimersByTimeAsync(4999);
    expect(store.dueRuns).toHaveBeenCalledTimes(0);
    await jest.advanceTimersByTimeAsync(1);
    expect(store.dueRuns).toHaveBeenCalledTimes(1); // full batch: next pass after one poll interval
    await jest.advanceTimersByTimeAsync(1000);
    expect(store.dueRuns).toHaveBeenCalledTimes(2); // empty: back to the configured period
    await jest.advanceTimersByTimeAsync(4999);
    expect(store.dueRuns).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(1);
    expect(store.dueRuns).toHaveBeenCalledTimes(3);
    await reconciler.onModuleDestroy();
    batches = [];
    await jest.advanceTimersByTimeAsync(60_000);
    expect(store.dueRuns).toHaveBeenCalledTimes(3);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('waits for a running pass on shutdown and refreshes no further run after it', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { reconciler, execution } = build(0, ['a', 'b'], async () => {
      await gate;
      return true;
    });
    const pass = reconciler.tick();
    await new Promise((resolve) => setImmediate(resolve));
    let destroyed = false;
    const shutdown = reconciler.onModuleDestroy().then(() => {
      destroyed = true;
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(destroyed).toBe(false);
    release();
    await expect(pass).resolves.toMatchObject({ refreshed: 1 });
    await shutdown;
    expect(destroyed).toBe(true);
    expect(execution.refreshRun).toHaveBeenCalledTimes(1);
  });
});
