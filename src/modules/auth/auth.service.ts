import {
  ForbiddenException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { PrismaService } from '../../database/prisma.service.js';
import {
  RateLimitService,
  RATE_WINDOW_MS,
  type RateRule,
} from '../rate-limit/rate-limit.service.js';
import { PasswordService } from '../users/password.service.js';
import { LoginDto } from './login.dto.js';
import {
  clientAddress,
  csrfToken,
  sessionCookie,
  tokenHash,
  type SessionContext,
} from './auth-http.js';

const userSelect = { id: true, name: true, email: true, role: true } as const;
// A valid fixed-cost hash ensures unknown accounts still perform scrypt.
const DUMMY_HASH = `scrypt$131072$8$1$${'0'.repeat(32)}$${'0'.repeat(128)}`;
export const LOGIN_WINDOW_MS = RATE_WINDOW_MS;
// Per-address limits are sized for a class of ~40 behind one school NAT; the
// per-account limit is what stops password guessing.
export const AUTH_LIMITS = {
  newSession: { kind: 'bootstrap-ip', maximum: 200, windowMs: RATE_WINDOW_MS },
  loginAddress: { kind: 'login-ip', maximum: 100, windowMs: RATE_WINDOW_MS },
  loginAccount: { kind: 'login-email', maximum: 5, windowMs: RATE_WINDOW_MS },
} satisfies Record<string, RateRule>;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly config: ConfigService,
    private readonly limits: RateLimitService,
  ) {}

  get secureCookie(): boolean {
    return this.config.getOrThrow<boolean>('SESSION_COOKIE_SECURE');
  }

  private async safe<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível acessar a autenticação.', {
        cause: error,
      });
    }
  }

  checkRequestOrigin(request: IncomingMessage): void {
    const origin = request.headers.origin;
    const allowed = this.config.getOrThrow<string[]>('AUTH_ALLOWED_ORIGINS');
    if (
      request.headers['sec-fetch-site'] === 'cross-site' ||
      (origin !== undefined && (typeof origin !== 'string' || !allowed.includes(origin)))
    ) {
      throw new ForbiddenException('Origem não permitida.');
    }
  }

  async resolve(request: IncomingMessage): Promise<SessionContext | null> {
    const token = sessionCookie(request);
    if (!token) return null;
    return this.safe(async () => {
      const row = await this.prisma.authSession.findUnique({
        where: { tokenHash: tokenHash(token) },
        select: { tokenHash: true, expiresAt: true, user: { select: userSelect } },
      });
      if (!row || row.expiresAt <= new Date()) return null;
      return { ...row, token };
    });
  }

  bootstrap(request: IncomingMessage): Promise<SessionContext> {
    this.checkRequestOrigin(request);
    return this.safe(async () => {
      const now = new Date();
      // Reusing a valid session is free: only issuing a new row is limited.
      const existing = await this.resolve(request);
      if (existing) return existing;
      await this.limits.consume(AUTH_LIMITS.newSession, clientAddress(request), now);
      await this.prisma.authSession.deleteMany({ where: { expiresAt: { lte: now } } });
      await this.limits.purgeExpired(now);
      const token = randomBytes(32).toString('hex');
      const row = await this.prisma.authSession.create({
        data: { tokenHash: tokenHash(token), expiresAt: new Date(now.getTime() + LOGIN_WINDOW_MS) },
        select: { tokenHash: true, expiresAt: true },
      });
      return { ...row, token, user: null };
    });
  }

  login(
    input: LoginDto,
    current: SessionContext,
    request: IncomingMessage,
  ): Promise<SessionContext> {
    return this.safe(async () => {
      const now = new Date();
      await this.limits.consume(AUTH_LIMITS.loginAddress, clientAddress(request), now);
      await this.limits.consume(AUTH_LIMITS.loginAccount, input.email, now);
      const user = await this.prisma.user.findUnique({
        where: { email: input.email },
        select: { ...userSelect, passwordHash: true },
      });
      const valid = await this.passwords.verify(input.password, user?.passwordHash ?? DUMMY_HASH);
      if (!valid || !user) throw new UnauthorizedException('E-mail ou senha inválidos.');
      const { passwordHash: _passwordHash, ...publicUser } = user;
      const token = randomBytes(32).toString('hex');
      const expiresAt = new Date(
        now.getTime() + this.config.getOrThrow<number>('SESSION_TTL_SECONDS') * 1000,
      );
      await this.prisma.$transaction(async (tx) => {
        const consumed = await tx.authSession.deleteMany({
          where: { tokenHash: current.tokenHash, expiresAt: { gt: new Date() } },
        });
        if (!consumed.count) throw new UnauthorizedException('Sessão expirada.');
        await tx.authSession.create({
          data: { tokenHash: tokenHash(token), userId: user.id, expiresAt },
        });
      });
      return { token, tokenHash: tokenHash(token), expiresAt, user: publicUser };
    });
  }

  logout(session: SessionContext): Promise<void> {
    return this.safe(async () => {
      await this.prisma.authSession.deleteMany({ where: { tokenHash: session.tokenHash } });
    });
  }

  response(session: SessionContext) {
    return {
      user: session.user,
      csrfToken: csrfToken(session.token),
      expiresAt: session.expiresAt,
    };
  }
}
