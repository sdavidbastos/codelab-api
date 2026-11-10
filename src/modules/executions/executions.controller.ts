import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CreateExecutionDto } from './create-execution.dto.js';
import { ExecutionsService } from './executions.service.js';

@Controller('executions')
export class ExecutionsController {
  constructor(private readonly executions: ExecutionsService) {}

  @Post()
  @HttpCode(202)
  create(@Body() input: CreateExecutionDto) { return this.executions.create(input); }

  @Get(':id')
  get(@Param('id', new ParseUUIDPipe()) id: string) { return this.executions.get(id); }
}
