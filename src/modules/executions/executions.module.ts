import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { Judge0Module } from '../../integrations/judge0/judge0.module.js';
import { ExecutionsController } from './executions.controller.js';
import { ExecutionsService } from './executions.service.js';

@Module({
  imports: [DatabaseModule, Judge0Module], controllers: [ExecutionsController],
  providers: [ExecutionsService],
})
export class ExecutionsModule {}
