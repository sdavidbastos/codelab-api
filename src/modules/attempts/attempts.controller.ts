import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, SessionGuard, SessionRoles } from '../auth/session.guard.js';
import type { SessionUser } from '../auth/auth-http.js';
import { AttemptExecutionService } from './attempt-execution.service.js';
import { AttemptActionDto, CreateAttemptDto } from './attempt.dto.js';
import { AttemptsService } from './attempts.service.js';

@Controller()
@UseGuards(SessionGuard)
@SessionRoles('STUDENT', 'TEACHER')
export class AttemptsController {
  constructor(
    private readonly attempts: AttemptsService,
    private readonly execution: AttemptExecutionService,
  ) {}

  @Post('activities/:activityId/attempts')
  @SessionRoles('STUDENT')
  create(
    @Param('activityId', new ParseUUIDPipe()) id: string,
    @Body() input: CreateAttemptDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.attempts.create(id, input, user.id);
  }

  @Post('attempts/:id/dispatch')
  @SessionRoles('STUDENT')
  @HttpCode(200)
  dispatch(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() _input: AttemptActionDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.execution.dispatch(id, user);
  }

  @Get('attempts/:id/evaluation')
  evaluation(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: SessionUser) {
    return this.execution.get(id, user);
  }

  @Get('attempts/:id')
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: SessionUser) {
    return this.attempts.get(id, user);
  }
}
