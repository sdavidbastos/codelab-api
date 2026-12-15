import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { Judge0Module } from '../../integrations/judge0/judge0.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { RateLimitModule } from '../rate-limit/rate-limit.module.js';
import { ExecutionsController } from './executions.controller.js';
import { ExecutionsService } from './executions.service.js';

@Module({
  imports: [DatabaseModule, Judge0Module, AuthModule, RateLimitModule],
  controllers: [ExecutionsController],
  providers: [ExecutionsService],
})
export class ExecutionsModule {}
