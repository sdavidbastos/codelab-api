import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnvironment } from './config/environment.js';
import { HealthModule } from './modules/health/health.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { ExecutionsModule } from './modules/executions/executions.module.js';
import { QuestionsModule } from './modules/questions/questions.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { ClassroomsModule } from './modules/classrooms/classrooms.module.js';
import { AttemptsModule } from './modules/attempts/attempts.module.js';
import { ContractsModule } from './modules/contracts/contracts.module.js';
import { ActivitiesModule } from './modules/activities/activities.module.js';
import { StarterQuestionsModule } from './modules/starter-questions/starter-questions.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      skipProcessEnv: true,
      cache: true,
      validate: validateEnvironment,
    }),
    HealthModule,
    UsersModule,
    AuthModule,
    ExecutionsModule,
    QuestionsModule,
    ClassroomsModule,
    ActivitiesModule,
    ContractsModule,
    AttemptsModule,
    StarterQuestionsModule,
  ],
})
export class AppModule {}
