import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { errorCode, errorName } from '../../api-exception.filter.js';
import type { ApiEnvironment } from '../../config/environment.js';
import { AttemptExecutionService } from './attempt-execution.service.js';
import { AttemptExecutionStore } from './attempt-execution.store.js';
import { POLL_INTERVAL_MS } from './attempt-execution-policy.js';

export const RECONCILER_BATCH_RUNS = 20;

/**
 * R2: finishes evaluations whose student closed the tab, without a queue or worker. Every
 * EVALUATION_RECONCILER_MS it expires stale dispatches and refreshes up to 20 runs waiting on the
 * executor, longest-waiting first, through the same durable lease as student polls: never two
 * GETs for one run at once, across tabs and API processes. One run at a time, so it holds at most
 * one database connection. It never dispatches: a registered, never-sent run stays NOT_DISPATCHED.
 * Started explicitly by the HTTP server (main.ts), never by the CLIs that share AppModule.
 */
@Injectable()
export class EvaluationReconciler implements OnModuleDestroy {
  private readonly logger = new Logger('EvaluationReconciler');
  private readonly intervalMs: number;
  private timer?: NodeJS.Timeout;
  private running?: Promise<unknown>;
  private stopped = false;

  constructor(
    config: ConfigService<ApiEnvironment, true>,
    private readonly store: AttemptExecutionStore,
    private readonly execution: AttemptExecutionService,
  ) {
    this.intervalMs = config.get('EVALUATION_RECONCILER_MS', { infer: true }) ?? 0;
  }

  /** Starts the periodic passes; a no-op when disabled (0) or already started. */
  start() {
    if (this.intervalMs > 0 && !this.timer && !this.stopped) this.schedule(this.intervalMs);
  }

  // Stops before the database disconnects (onApplicationShutdown), letting a running pass finish.
  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  private schedule(delayMs: number) {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      // A full batch means more runs are due: come back after one poll interval.
      void this.tick().then((result) =>
        this.schedule(result.due >= RECONCILER_BATCH_RUNS ? POLL_INTERVAL_MS : this.intervalMs),
      );
    }, delayMs);
    this.timer.unref();
  }

  /** One pass. Never throws: failures are logged once per pass, by class/code only. */
  tick(): Promise<{ due: number; refreshed: number; failed: number }> {
    const pass = this.pass();
    this.running = pass;
    return pass;
  }

  private async pass() {
    const result = { due: 0, refreshed: 0, failed: 0 };
    let failure: unknown;
    try {
      await this.store.expireStaleDispatches();
      const runIds = await this.store.dueRuns(RECONCILER_BATCH_RUNS);
      result.due = runIds.length;
      for (const runId of runIds) {
        if (this.stopped) break;
        try {
          if (await this.execution.refreshRun(runId)) result.refreshed++;
        } catch (error: unknown) {
          result.failed++;
          failure ??= error;
        }
      }
    } catch (error: unknown) {
      result.failed++;
      failure ??= error;
    }
    if (failure !== undefined) {
      this.logger.warn(
        JSON.stringify({
          event: 'reconciler_failed',
          due: result.due,
          failed: result.failed,
          error: errorName(failure),
          code: errorCode(failure),
        }),
      );
    }
    return result;
  }
}
