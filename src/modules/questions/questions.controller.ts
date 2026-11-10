import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  CreateQuestionDto,
  ListQuestionsDto,
  PublishQuestionDto,
  UpdateQuestionDto,
} from './question.dto.js';
import { QuestionsService } from './questions.service.js';

@Controller('questions')
export class QuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  @Post()
  create(@Body() input: CreateQuestionDto) {
    return this.questions.create(input);
  }

  @Get()
  list(@Query() query: ListQuestionsDto) {
    return this.questions.list(query);
  }

  @Get(':id')
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.questions.get(id);
  }

  @Patch(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() input: UpdateQuestionDto) {
    return this.questions.update(id, input);
  }

  @Post(':id/publish')
  @HttpCode(200)
  publish(@Param('id', new ParseUUIDPipe()) id: string, @Body() _input: PublishQuestionDto) {
    return this.questions.publish(id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.questions.remove(id);
  }
}
