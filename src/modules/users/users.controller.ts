import { Body, Controller, Post } from '@nestjs/common';
import { CreateUserDto } from './create-user.dto.js';
import { UsersService } from './users.service.js';
import type { UserResponse } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Post()
  register(@Body() input: CreateUserDto): Promise<UserResponse> {
    return this.users.registerStudent(input);
  }
}
