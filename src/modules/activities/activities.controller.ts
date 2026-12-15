import {
  Body,
  Controller,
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
import { ActivityActionDto, CreateActivityDto, ListActivitiesDto } from './activity.dto.js';
import { ActivitiesService } from './activities.service.js';

@Controller()
@UseGuards(SessionGuard)
@SessionRoles('TEACHER', 'STUDENT')
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService) {}

  @Post('classrooms/:classroomId/activities')
  @SessionRoles('TEACHER')
  create(
    @Param('classroomId', new ParseUUIDPipe()) id: string,
    @Body() input: CreateActivityDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.activities.create(id, input, user.id);
  }

  @Get('classrooms/:classroomId/activities')
  list(
    @Param('classroomId', new ParseUUIDPipe()) id: string,
    @Query() query: ListActivitiesDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.activities.list(id, query, user);
  }

  @Get('activities/:id')
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: SessionUser) {
    return this.activities.get(id, user);
  }

  @Post('activities/:id/open')
  @SessionRoles('TEACHER')
  @HttpCode(200)
  open(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() _input: ActivityActionDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.activities.open(id, user.id);
  }

  @Post('activities/:id/close')
  @SessionRoles('TEACHER')
  @HttpCode(200)
  close(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() _input: ActivityActionDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.activities.close(id, user.id);
  }
}
