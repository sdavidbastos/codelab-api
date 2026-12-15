import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, SessionGuard, SessionRoles } from '../auth/session.guard.js';
import type { SessionUser } from '../auth/auth-http.js';
import { CreateClassroomDto, ListClassroomsDto, UpdateClassroomDto } from './classroom.dto.js';
import { ClassroomsService } from './classrooms.service.js';

@Controller('classrooms')
@UseGuards(SessionGuard)
export class ClassroomsController {
  constructor(private readonly classrooms: ClassroomsService) {}

  @Post()
  @SessionRoles('TEACHER')
  create(@Body() input: CreateClassroomDto, @CurrentUser() user: SessionUser) {
    return this.classrooms.create(input, user.id);
  }

  @Get()
  list(@Query() query: ListClassroomsDto, @CurrentUser() user: SessionUser) {
    return this.classrooms.list(query, user);
  }

  @Get(':id')
  get(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: SessionUser) {
    return this.classrooms.get(id, user);
  }

  @Patch(':id')
  @SessionRoles('TEACHER')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() input: UpdateClassroomDto,
    @CurrentUser() user: SessionUser,
  ) {
    return this.classrooms.update(id, input, user.id);
  }
}
