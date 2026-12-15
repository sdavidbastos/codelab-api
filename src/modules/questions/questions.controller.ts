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
  UseGuards,
} from '@nestjs/common';
import {
  CreateQuestionDto,
  ListQuestionsDto,
  PublishQuestionDto,
  UpdateQuestionDto,
  QuestionPaginationDto,
  QuestionVersionParamsDto,
} from './question.dto.js';
import { CurrentUser, SessionGuard, SessionRoles } from '../auth/session.guard.js';
import type { SessionUser } from '../auth/auth-http.js';
import { QuestionsService } from './questions.service.js';

@Controller('questions')
@UseGuards(SessionGuard)
@SessionRoles('TEACHER')
export class QuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  @Post()
  create(@Body() input: CreateQuestionDto, @CurrentUser() user: SessionUser) {
    return this.questions.create(input, user.id);
  }

  @Get()
  list(@Query() query: ListQuestionsDto, @CurrentUser() user: SessionUser) {
    return this.questions.list(query, user.id);
  }

  @Get(':id')
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: SessionUser) {
    return this.questions.get(id, user.id);
  }

  @Patch(':id')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: UpdateQuestionDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.questions.update(id, input, user.id);
  }

  @Post(':id/publish')
  @HttpCode(200)
  publish(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() _input: PublishQuestionDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.questions.publish(id, user.id);
  }

  @Post(':id/draft')
  @HttpCode(200)
  openDraft(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() _input: PublishQuestionDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.questions.openDraft(id, user.id);
  }

  @Get(':id/versions')
  listVersions(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: QuestionPaginationDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.questions.listVersions(id, query, user.id);
  }

  @Get(':id/versions/:versionNumber')
  getVersion(@Param() params: QuestionVersionParamsDto, @CurrentUser() user: SessionUser) {
    return this.questions.getVersion(params.id, params.versionNumber, user.id);
  }

  @Get(':id/versions/:versionNumber/preview')
  previewVersion(@Param() params: QuestionVersionParamsDto, @CurrentUser() user: SessionUser) {
    return this.questions.previewVersion(params.id, params.versionNumber, user.id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: SessionUser) {
    return this.questions.remove(id, user.id);
  }
}
