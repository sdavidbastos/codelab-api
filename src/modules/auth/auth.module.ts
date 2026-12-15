import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { RateLimitModule } from '../rate-limit/rate-limit.module.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { SessionGuard } from './session.guard.js';

@Module({
  imports: [DatabaseModule, UsersModule, RateLimitModule],
  controllers: [AuthController],
  providers: [AuthService, SessionGuard],
  exports: [SessionGuard, AuthService],
})
export class AuthModule {}
