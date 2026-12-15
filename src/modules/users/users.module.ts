import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { RateLimitModule } from '../rate-limit/rate-limit.module.js';
import { PasswordService } from './password.service.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [DatabaseModule, RateLimitModule],
  controllers: [UsersController],
  providers: [UsersService, PasswordService],
  exports: [UsersService, PasswordService],
})
export class UsersModule {}
