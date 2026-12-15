import { Body, Controller, Post, Req } from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { clientAddress } from '../auth/auth-http.js';
import { CreateUserDto } from './create-user.dto.js';
import { UsersService } from './users.service.js';
import type { UserResponse } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Post()
  register(@Body() input: CreateUserDto, @Req() request: IncomingMessage): Promise<UserResponse> {
    return this.users.registerStudent(input, clientAddress(request));
  }
}
