import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '../../generated/prisma/client.js';
import { AuthService } from './auth.service.js';
import { validCsrf, type AuthRequest, type SessionContext, type SessionUser } from './auth-http.js';

export const SessionRoles = (...roles: UserRole[]) => SetMetadata('session:roles', roles);
export const AnonymousSession = () => SetMetadata('session:anonymous', true);
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionUser => {
    const user = context.switchToHttp().getRequest<AuthRequest>().auth?.user;
    if (!user) throw new UnauthorizedException('Autenticação necessária.');
    return user;
  },
);
export const CurrentSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionContext => {
    const session = context.switchToHttp().getRequest<AuthRequest>().auth;
    if (!session) throw new UnauthorizedException('Sessão necessária.');
    return session;
  },
);

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    context
      .switchToHttp()
      .getResponse<{ setHeader(name: string, value: string): void }>()
      .setHeader('Cache-Control', 'no-store');
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const session = await this.auth.resolve(request);
    const targets = [context.getHandler(), context.getClass()];
    if (
      !session ||
      (!session.user && !this.reflector.getAllAndOverride<boolean>('session:anonymous', targets))
    ) {
      throw new UnauthorizedException('Autenticação necessária.');
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method ?? '')) {
      this.auth.checkRequestOrigin(request);
      if (!validCsrf(request, session.token)) throw new ForbiddenException('Token CSRF inválido.');
    }
    const roles = this.reflector.getAllAndOverride<UserRole[]>('session:roles', targets);
    if (roles && (!session.user || !roles.includes(session.user.role)))
      throw new ForbiddenException('Acesso não permitido.');
    request.auth = session;
    return true;
  }
}
