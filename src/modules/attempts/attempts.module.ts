import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { Judge0Module } from '../../integrations/judge0/judge0.module.js';
import { AttemptExecutionStore } from './attempt-execution.store.js';
import { AttemptExecutionService } from './attempt-execution.service.js';
import { AttemptsController } from './attempts.controller.js';
import { AttemptsService } from './attempts.service.js';

@Module({ imports: [DatabaseModule, AuthModule, Judge0Module], controllers: [AttemptsController], providers: [AttemptsService, AttemptExecutionStore, AttemptExecutionService] })
export class AttemptsModule {}
