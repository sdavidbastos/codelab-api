import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ClassroomsController } from './classrooms.controller.js';
import { EnrollmentsController } from './enrollments.controller.js';
import { ClassroomsService } from './classrooms.service.js';
import { EnrollmentsService } from './enrollments.service.js';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [ClassroomsController, EnrollmentsController],
  providers: [ClassroomsService, EnrollmentsService],
})
export class ClassroomsModule {}
