import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { TooManyRequestsException } from './too-many-requests.exception.js';

export interface RateRule {
  kind: string;
  maximum: number;
  windowMs: number;
  message?: string;
}
export const RATE_WINDOW_MS = 15 * 60 * 1000;
type Client = PrismaService | Prisma.TransactionClient;

// Fixed windows persisted in PostgreSQL: the increment is atomic, so
// concurrent requests and API restarts cannot bypass a limit. Only a hash of
// kind/identity/window is stored, never the e-mail or address itself.
@Injectable()
export class RateLimitService {
  constructor(private readonly prisma: PrismaService) {}

  async consume(
    rule: RateRule,
    identity: string,
    now = new Date(),
    client: Client = this.prisma,
  ): Promise<void> {
    const bucket = Math.floor(now.getTime() / rule.windowMs);
    const key = createHash('sha256').update(`${rule.kind}:${identity}:${bucket}`).digest('hex');
    const expiresAt = new Date((bucket + 1) * rule.windowMs);
    const row = await client.authRateLimit.upsert({
      where: { key },
      create: { key, attempts: 1, expiresAt },
      update: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    if (row.attempts > rule.maximum) {
      throw new TooManyRequestsException(
        rule.message ?? 'Muitas tentativas. Tente novamente mais tarde.',
        expiresAt.getTime() - now.getTime(),
      );
    }
  }

  async purgeExpired(now = new Date()): Promise<void> {
    await this.prisma.authRateLimit.deleteMany({ where: { expiresAt: { lte: now } } });
  }
}
