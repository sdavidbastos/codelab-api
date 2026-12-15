import { jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../src/generated/prisma/client.js';
import type { PrismaService } from '../src/database/prisma.service.js';
import { DEFAULT_ATTEMPT_QUOTA } from '../src/modules/attempts/attempt-quota.js';
import { AttemptsService } from '../src/modules/attempts/attempts.service.js';

// R2: the per-student lock already serializes identical requests, so a unique-key conflict is
// not expected. If one ever happens, running again must turn it into the usual replay (or 409),
// never the generic 503 the earlier code returned.
describe('R2 registration unique-key conflict', () => {
  const conflict = () =>
    new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    });
  const input = { requestId: randomUUID(), sourceCode: 'print(1)\n' };

  it('runs the registration again once and returns what the committed request produced', async () => {
    const replay = { id: randomUUID() };
    const transaction = jest
      .fn<(work: unknown) => Promise<unknown>>()
      .mockRejectedValueOnce(conflict())
      .mockResolvedValueOnce(replay);
    const service = new AttemptsService(
      { $transaction: transaction } as unknown as PrismaService,
      DEFAULT_ATTEMPT_QUOTA,
    );
    await expect(service.create(randomUUID(), input, randomUUID())).resolves.toBe(replay);
    expect(transaction).toHaveBeenCalledTimes(2);
  });

  it('does not loop: a second conflict is the usual sanitized 503', async () => {
    const transaction = jest
      .fn<(work: unknown) => Promise<unknown>>()
      .mockRejectedValue(conflict());
    const service = new AttemptsService(
      { $transaction: transaction } as unknown as PrismaService,
      DEFAULT_ATTEMPT_QUOTA,
    );
    await expect(service.create(randomUUID(), input, randomUUID())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(transaction).toHaveBeenCalledTimes(2);
  });

  it('does not retry other database failures', async () => {
    const transaction = jest.fn<(work: unknown) => Promise<unknown>>().mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Foreign key', {
        code: 'P2003',
        clientVersion: 'test',
      }),
    );
    const service = new AttemptsService(
      { $transaction: transaction } as unknown as PrismaService,
      DEFAULT_ATTEMPT_QUOTA,
    );
    await expect(service.create(randomUUID(), input, randomUUID())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
