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
import type { SessionUser } from '../auth/auth-http.js';
import { CurrentUser, SessionGuard } from '../auth/session.guard.js';
import { CreateExecutionDto } from './create-execution.dto.js';
import { ExecutionsService } from './executions.service.js';

// R1: practice requires an account (any role). POST also checks origin/CSRF.
@Controller('executions')
@UseGuards(SessionGuard)
export class ExecutionsController {
  constructor(private readonly executions: ExecutionsService) {}

  @Post()
  @HttpCode(202)
  create(@Body() input: CreateExecutionDto, @CurrentUser() user: SessionUser) {
    return this.executions.create(input, user.id);
  }

  @Get(':id')
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: SessionUser) {
    return this.executions.get(id, user.id);
  }
}
