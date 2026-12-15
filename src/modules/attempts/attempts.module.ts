import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { Judge0Module } from '../../integrations/judge0/judge0.module.js';
import { AttemptExecutionStore } from './attempt-execution.store.js';
import { ATTEMPT_QUOTA, DEFAULT_ATTEMPT_QUOTA } from './attempt-quota.js';
import { AttemptExecutionService } from './attempt-execution.service.js';
import { AttemptResultsController } from './attempt-results.controller.js';
import { AttemptResultsService } from './attempt-results.service.js';
import { AttemptsController } from './attempts.controller.js';
import { AttemptsService } from './attempts.service.js';
import { EvaluationReconciler } from './evaluation-reconciler.js';

@Module({
  imports: [DatabaseModule, AuthModule, Judge0Module],
  controllers: [AttemptsController, AttemptResultsController],
  providers: [
    AttemptsService,
    AttemptExecutionStore,
    AttemptExecutionService,
    AttemptResultsService,
    EvaluationReconciler,
    { provide: ATTEMPT_QUOTA, useValue: DEFAULT_ATTEMPT_QUOTA },
  ],
})
export class AttemptsModule {}
