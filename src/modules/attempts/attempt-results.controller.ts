import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { CurrentUser, SessionGuard, SessionRoles } from '../auth/session.guard.js';
import type { SessionUser } from '../auth/auth-http.js';
import { ClassroomPaginationDto } from '../classrooms/classroom.dto.js';
import {
  ActivityProgressDto,
  ResultsQueryDto,
  RunResultsParamsDto,
  TeacherAttemptsDto,
} from './attempt-results.dto.js';
import { AttemptResultsService } from './attempt-results.service.js';

@Controller()
@UseGuards(SessionGuard)
@SessionRoles('STUDENT', 'TEACHER')
export class AttemptResultsController {
  constructor(private readonly results: AttemptResultsService) {}

  @Get('attempts/:id/results')
  detail(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() _query: ResultsQueryDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.results.results(id, user);
  }

  @Get('attempts/:id/runs/:runNumber/results')
  run(
    @Param() params: RunResultsParamsDto,
    @Query() _query: ResultsQueryDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.results.results(params.id, user, params.runNumber);
  }

  @Get('activities/:activityId/attempts')
  @SessionRoles('STUDENT')
  own(
    @Param('activityId', new ParseUUIDPipe()) id: string,
    @Query() query: ClassroomPaginationDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.results.ownHistory(id, query, user);
  }

  @Get('classrooms/:classroomId/attempts')
  @SessionRoles('TEACHER')
  teacher(
    @Param('classroomId', new ParseUUIDPipe()) id: string,
    @Query() query: TeacherAttemptsDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.results.teacherHistory(id, query, user.id);
  }

  @Get('activities/:activityId/progress')
  @SessionRoles('TEACHER')
  progress(
    @Param('activityId', new ParseUUIDPipe()) id: string,
    @Query() query: ActivityProgressDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.results.progress(id, query, user.id);
  }
}
