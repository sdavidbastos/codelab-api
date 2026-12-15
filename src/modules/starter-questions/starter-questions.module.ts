import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { QuestionsModule } from '../questions/questions.module.js';
import { StarterQuestionsService } from './starter-questions.service.js';

// No controller: provisioning runs only from the CLI (./scripts/api up and create-teacher).
@Module({
  imports: [DatabaseModule, QuestionsModule],
  providers: [StarterQuestionsService],
  exports: [StarterQuestionsService],
})
export class StarterQuestionsModule {}
