import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, SessionGuard, SessionRoles } from '../auth/session.guard.js';
import type { SessionUser } from '../auth/auth-http.js';
import { CreateAttemptDto } from './attempt.dto.js';
import { AttemptsService } from './attempts.service.js';

@Controller()
@UseGuards(SessionGuard)
@SessionRoles('STUDENT', 'TEACHER')
export class AttemptsController {
  constructor(private readonly attempts: AttemptsService) {}

  @Post('activities/:activityId/attempts')
  @SessionRoles('STUDENT')
  create(@Param('activityId', new ParseUUIDPipe()) id: string, @Body() input: CreateAttemptDto, @CurrentUser() user: SessionUser) {
    return this.attempts.create(id, input, user.id);
  }

  @Get('attempts/:id')
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: SessionUser) {
    return this.attempts.get(id, user);
  }
}
