import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { ExecutionsService } from '../src/modules/executions/executions.service.js';
import { configureHttp } from '../src/setup-http.js';

describe('Execution HTTP input (service simulated)', () => {
  let app: INestApplication; let calls: unknown[];
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue({})
      .overrideProvider(ExecutionsService).useValue({
        create: async (input: unknown) => { calls.push(input); return { id: 'synthetic', state: 'QUEUED' }; },
      }).compile();
    app = module.createNestApplication({ logger: false }); configureHttp(app); await app.init();
  });
  beforeEach(() => { calls = []; });
  afterAll(async () => { await app.close(); });
  it('accepts source and public input without requiring an account for local practice', async () => {
    const input = { sourceCode: 'print("hello")', stdin: '', expectedOutput: 'hello\n', language: 'python3' };
    await request(app.getHttpServer()).post('/api/executions').send(input).expect(202);
    expect(calls).toEqual([input]);
  });
  it.each([
    {}, { sourceCode: '' }, { sourceCode: ' ' }, { sourceCode: 1 }, { sourceCode: 'x'.repeat(20001) },
    { sourceCode: 'pass', language: 'ruby' }, { sourceCode: 'pass', language: null },
    { sourceCode: 'pass', stdin: null }, { sourceCode: 'pass', expectedOutput: null },
    { sourceCode: 'pass', stdin: 'x'.repeat(10001) },
  ])('rejects invalid input before dispatch', async input => {
    await request(app.getHttpServer()).post('/api/executions').send(input).expect(400);
    expect(calls).toHaveLength(0);
  });
  it.each(['language_id', 'enable_network', 'cpu_time_limit', 'callback_url', 'judgeToken', 'userId'])
  ('rejects client-controlled internal parameter %s', async key => {
    await request(app.getHttpServer()).post('/api/executions').send({ sourceCode: 'pass', [key]: 'injected' }).expect(400);
    expect(calls).toHaveLength(0);
  });
  it('validates the public UUID before reading or contacting the engine', async () => {
    await request(app.getHttpServer()).get('/api/executions/not-a-uuid').expect(400);
  });
});
