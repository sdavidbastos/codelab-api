import { HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Judge0Port } from '../../integrations/judge0/judge0.port.js';
import type {
  BatchDispatchResult,
  BatchPollResult,
} from '../../integrations/judge0/judge0.port.js';
import type { SessionUser } from '../auth/auth-http.js';
import { AttemptExecutionStore } from './attempt-execution.store.js';
import { executionSummary } from './attempt-execution-policy.js';

@Injectable()
export class AttemptExecutionService {
  constructor(
    private readonly store: AttemptExecutionStore,
    private readonly judge: Judge0Port,
  ) {}

  private async safe<T>(attemptId: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException(
        {
          message:
            'Não foi possível atualizar a avaliação. Consulte a tentativa; não reenvie automaticamente.',
          attemptId,
        },
        { cause: error },
      );
    }
  }

  dispatch(attemptId: string, user: SessionUser) {
    return this.safe(attemptId, async () => {
      const before = await this.store.read(attemptId, user);
      if (!executionSummary(attemptId, before).canDispatch) {
        await this.store.expireDispatch(before.id);
        return executionSummary(attemptId, await this.store.read(attemptId, user));
      }
      // Failure here precedes the durable claim and any POST: READY is retained.
      const version = await this.judge.version();
      const languageId = await this.judge.pythonLanguageId();
      const plan = await this.store.claimDispatch(attemptId, user, { version, languageId });
      if (plan) {
        let outcomes: BatchDispatchResult[];
        try {
          outcomes = await this.judge.submitBatch(plan.items);
        } catch {
          outcomes = [];
        } // Acceptance may be unknown. Never retry POST.
        let storageFailed = false;
        // Each confirmation is committed independently; failure of one token
        // must not roll back tokens of the other cases already accepted.
        for (const item of plan.items) {
          const matches = outcomes.filter((outcome) => outcome.id === item.id);
          const outcome =
            matches.length === 1 ? matches[0].outcome : { kind: 'uncertain' as const };
          try {
            await this.store.saveDispatch(plan.runId, item.id, outcome);
          } catch {
            storageFailed = true;
          }
        }
        if (storageFailed) throw new Error('Dispatch persistence unavailable');
      }
      return executionSummary(attemptId, await this.store.read(attemptId, user));
    });
  }

  get(attemptId: string, user: SessionUser) {
    return this.safe(attemptId, async () => {
      const before = await this.store.read(attemptId, user);
      await this.refreshRun(before.id);
      return executionSummary(attemptId, await this.store.read(attemptId, user));
    });
  }

  /**
   * Expires a stale dispatch and, when the run's polling slot is free, asks the executor once.
   * Shared by student polls and the R2 reconciler; the durable lease keeps it to one GET per run
   * at a time across tabs and processes. Returns whether the executor was consulted.
   */
  async refreshRun(runId: string): Promise<boolean> {
    await this.store.expireDispatch(runId);
    const claimed = await this.store.claimPoll(runId);
    if (!claimed) return false;
    let outcomes: BatchPollResult[];
    try {
      outcomes = await this.judge.pollBatch(claimed.items);
    } catch {
      outcomes = [];
    }
    // Correlation stays within the exact requested ID/token pairs. The B10
    // adapter validates HTTP results; this also guards a substituted port.
    const matching = claimed.items.flatMap((item) => {
      const matches = outcomes.filter(
        (outcome) => outcome.id === item.id && outcome.token === item.token,
      );
      return matches.length === 1 ? [matches[0]] : [];
    });
    await this.store.savePoll(claimed.runId, matching);
    // If persistence fails/crashes, the durable lease expires naturally.
    // A late request may not release a newer request's polling lease.
    await this.store.releasePoll(claimed.runId, claimed.leaseId);
    return true;
  }
}
