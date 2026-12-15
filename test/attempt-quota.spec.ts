import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { ATTEMPT_QUOTA, DEFAULT_ATTEMPT_QUOTA } from '../src/modules/attempts/attempt-quota.js';

describe('R1 attempt quota wiring', () => {
  it('provides the user-decided quota: one run in progress (bounded by 120 s) and 30 s between attempts', async () => {
    expect(DEFAULT_ATTEMPT_QUOTA).toEqual({ cooldownMs: 30_000, inFlightMs: 120_000 });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
    try {
      expect(module.get(ATTEMPT_QUOTA)).toBe(DEFAULT_ATTEMPT_QUOTA);
    } finally {
      await module.close();
    }
  });
});
