import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, SessionGuard, SessionRoles } from '../auth/session.guard.js';
import type { SessionUser } from '../auth/auth-http.js';
import { ClassroomPaginationDto, CreateEnrollmentDto } from './classroom.dto.js';
import { EnrollmentsService } from './enrollments.service.js';

@Controller('classrooms/:classroomId/enrollments')
@UseGuards(SessionGuard)
@SessionRoles('TEACHER')
export class EnrollmentsController {
  constructor(private readonly enrollments: EnrollmentsService) {}

  @Post()
  enroll(
    @Param('classroomId', new ParseUUIDPipe()) classroomId: string,
    @Body() input: CreateEnrollmentDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.enrollments.enroll(classroomId, input, user.id);
  }

  @Get()
  list(
    @Param('classroomId', new ParseUUIDPipe()) classroomId: string,
    @Query() query: ClassroomPaginationDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.enrollments.list(classroomId, query, user.id);
  }

  @Delete(':studentId')
  @HttpCode(204)
  revoke(
    @Param('classroomId', new ParseUUIDPipe()) classroomId: string,
    @Param('studentId', new ParseUUIDPipe()) studentId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.enrollments.revoke(classroomId, studentId, user.id);
  }
}
