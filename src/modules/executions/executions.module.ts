import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { Judge0Port } from '../../integrations/judge0/judge0.port.js';
import { Judge0HttpAdapter } from '../../integrations/judge0/judge0-http.adapter.js';
import { ExecutionsController } from './executions.controller.js';
import { ExecutionsService } from './executions.service.js';

@Module({
  imports: [DatabaseModule], controllers: [ExecutionsController],
  providers: [ExecutionsService, { provide: Judge0Port, useClass: Judge0HttpAdapter }],
})
export class ExecutionsModule {}
