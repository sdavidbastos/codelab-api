import { ForbiddenException, HttpException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { PrismaService } from '../../database/prisma.service.js';
import { PasswordService } from '../users/password.service.js';
import { LoginDto } from './login.dto.js';
import { csrfToken, sessionCookie, tokenHash, type SessionContext } from './auth-http.js';

const userSelect = { id: true, name: true, email: true, role: true } as const;
// A valid fixed-cost hash ensures unknown accounts still perform scrypt.
const DUMMY_HASH = `scrypt$131072$8$1$${'0'.repeat(32)}$${'0'.repeat(128)}`;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly passwords: PasswordService,
    private readonly config: ConfigService) {}

  get secureCookie(): boolean { return this.config.getOrThrow<boolean>('SESSION_COOKIE_SECURE'); }

  private async safe<T>(work: () => Promise<T>): Promise<T> {
    try { return await work(); }
    catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível acessar a autenticação.');
    }
  }

  checkRequestOrigin(request: IncomingMessage): void {
    const origin = request.headers.origin;
    const allowed = this.config.getOrThrow<string[]>('AUTH_ALLOWED_ORIGINS');
    if (request.headers['sec-fetch-site'] === 'cross-site' ||
      (origin !== undefined && (typeof origin !== 'string' || !allowed.includes(origin)))) {
      throw new ForbiddenException('Origem não permitida.');
    }
  }

  // PostgreSQL increments atomically, so concurrent requests and API restarts
  // cannot bypass the limit. Proxy headers are deliberately not trusted.
  private async limit(kind: string, identity: string, maximum: number, now: Date): Promise<void> {
    const bucket = Math.floor(now.getTime() / LOGIN_WINDOW_MS);
    const key = tokenHash(`${kind}:${identity}:${bucket}`);
    const expiresAt = new Date((bucket + 1) * LOGIN_WINDOW_MS);
    const row = await this.prisma.authRateLimit.upsert({
      where: { key }, create: { key, attempts: 1, expiresAt },
      update: { attempts: { increment: 1 } }, select: { attempts: true },
    });
    if (row.attempts > maximum) throw new HttpException('Muitas tentativas. Tente novamente mais tarde.', 429);
  }

  async resolve(request: IncomingMessage): Promise<SessionContext | null> {
    const token = sessionCookie(request);
    if (!token) return null;
    return this.safe(async () => {
      const row = await this.prisma.authSession.findUnique({
        where: { tokenHash: tokenHash(token) }, select: { tokenHash: true, expiresAt: true, user: { select: userSelect } },
      });
      if (!row || row.expiresAt <= new Date()) return null;
      return { ...row, token };
    });
  }

  bootstrap(request: IncomingMessage): Promise<SessionContext> {
    this.checkRequestOrigin(request);
    return this.safe(async () => {
      const now = new Date();
      await this.limit('bootstrap-ip', request.socket.remoteAddress ?? 'unknown', 60, now);
      const existing = await this.resolve(request);
      if (existing) return existing;
      await this.prisma.authSession.deleteMany({ where: { expiresAt: { lte: now } } });
      await this.prisma.authRateLimit.deleteMany({ where: { expiresAt: { lte: now } } });
      const token = randomBytes(32).toString('hex');
      const row = await this.prisma.authSession.create({
        data: { tokenHash: tokenHash(token), expiresAt: new Date(now.getTime() + LOGIN_WINDOW_MS) },
        select: { tokenHash: true, expiresAt: true },
      });
      return { ...row, token, user: null };
    });
  }

  login(input: LoginDto, current: SessionContext, request: IncomingMessage): Promise<SessionContext> {
    return this.safe(async () => {
      const now = new Date();
      await this.limit('login-ip', request.socket.remoteAddress ?? 'unknown', 30, now);
      await this.limit('login-email', input.email, 5, now);
      const user = await this.prisma.user.findUnique({ where: { email: input.email }, select: { ...userSelect, passwordHash: true } });
      const valid = await this.passwords.verify(input.password, user?.passwordHash ?? DUMMY_HASH);
      if (!valid || !user) throw new UnauthorizedException('E-mail ou senha inválidos.');
      const { passwordHash: _passwordHash, ...publicUser } = user;
      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date(now.getTime() + this.config.getOrThrow<number>('SESSION_TTL_SECONDS') * 1000);
      await this.prisma.$transaction(async tx => {
        const consumed = await tx.authSession.deleteMany({ where: { tokenHash: current.tokenHash, expiresAt: { gt: new Date() } } });
        if (!consumed.count) throw new UnauthorizedException('Sessão expirada.');
        await tx.authSession.create({ data: { tokenHash: tokenHash(token), userId: user.id, expiresAt } });
      });
      return { token, tokenHash: tokenHash(token), expiresAt, user: publicUser };
    });
  }

  logout(session: SessionContext): Promise<void> {
    return this.safe(async () => { await this.prisma.authSession.deleteMany({ where: { tokenHash: session.tokenHash } }); });
  }

  response(session: SessionContext) {
    return { user: session.user, csrfToken: csrfToken(session.token), expiresAt: session.expiresAt };
  }
}
