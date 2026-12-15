import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { AuthService } from './auth.service.js';
import {
  clearSessionCookie,
  writeSessionCookie,
  type AuthRequest,
  type SessionContext,
} from './auth-http.js';
import { AnonymousSession, CurrentSession, SessionGuard } from './session.guard.js';
import { ChangePasswordDto } from './change-password.dto.js';
import { LoginDto } from './login.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('csrf')
  async csrf(@Req() request: AuthRequest, @Res({ passthrough: true }) response: ServerResponse) {
    const session = await this.auth.bootstrap(request);
    writeSessionCookie(response, session.token, session.expiresAt, this.auth.secureCookie);
    return this.auth.response(session);
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  @AnonymousSession()
  async login(
    @Body() input: LoginDto,
    @CurrentSession() current: SessionContext,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const session = await this.auth.login(input, current, request);
    writeSessionCookie(response, session.token, session.expiresAt, this.auth.secureCookie);
    return this.auth.response(session);
  }

  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentSession() session: SessionContext) {
    return this.auth.response(session);
  }

  @Post('password')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  async changePassword(
    @Body() input: ChangePasswordDto,
    @CurrentSession() current: SessionContext,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const session = await this.auth.changePassword(input, current);
    writeSessionCookie(response, session.token, session.expiresAt, this.auth.secureCookie);
    return this.auth.response(session);
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(SessionGuard)
  async logout(
    @CurrentSession() session: SessionContext,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    await this.auth.logout(session);
    clearSessionCookie(response, this.auth.secureCookie);
  }
}
