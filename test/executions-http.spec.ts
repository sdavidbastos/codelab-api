import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { csrfToken, type AuthRequest } from '../src/modules/auth/auth-http.js';
import { ExecutionsService } from '../src/modules/executions/executions.service.js';
import { TooManyRequestsException } from '../src/modules/rate-limit/too-many-requests.exception.js';
import { configureHttp } from '../src/setup-http.js';

describe('Execution HTTP input with real session/CSRF guards (service simulated)', () => {
  let app: INestApplication;
  let calls: unknown[][];
  let limited = false;
  const userId = 'e0100000-0000-4000-8000-000000000001';
  const token = 'e'.repeat(64);
  const headers = { Cookie: `codelab_session=${token}`, 'X-CSRF-Token': csrfToken(token) };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(AuthService)
      .useValue({
        resolve: async (req: AuthRequest) =>
          req.headers.cookie === headers.Cookie
            ? {
                token,
                tokenHash: 'f'.repeat(64),
                expiresAt: new Date('2030-01-01'),
                user: {
                  id: userId,
                  name: 'Synthetic',
                  email: 'practice@example.test',
                  role: 'STUDENT',
                },
              }
            : null,
        checkRequestOrigin: () => {},
      })
      .overrideProvider(ExecutionsService)
      .useValue({
        create: async (...args: unknown[]) => {
          if (limited) throw new TooManyRequestsException('Aguarde.', 12_300);
          calls.push(args);
          return { id: 'synthetic', state: 'QUEUED' };
        },
        get: async (...args: unknown[]) => {
          calls.push(args);
          return { id: 'synthetic', state: 'QUEUED' };
        },
      })
      .compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
  });
  beforeEach(() => {
    calls = [];
    limited = false;
  });
  afterAll(async () => {
    await app.close();
  });
  const post = () => request(app.getHttpServer()).post('/api/executions').set(headers);

  it('requires a session, and CSRF on POST, before validating or delegating', async () => {
    const input = { sourceCode: 'print("hello")' };
    await request(app.getHttpServer()).post('/api/executions').send(input).expect(401);
    await request(app.getHttpServer())
      .get('/api/executions/e0100000-0000-4000-8000-000000000002')
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/executions')
      .set('Cookie', headers.Cookie)
      .send(input)
      .expect(403);
    expect(calls).toHaveLength(0);
  });
  it('accepts source and public input and derives the owner from the session', async () => {
    const input = {
      sourceCode: 'print("hello")',
      stdin: '',
      expectedOutput: 'hello\n',
      language: 'python3',
    };
    await post().send(input).expect(202);
    expect(calls).toEqual([[input, userId]]);
    await request(app.getHttpServer())
      .get('/api/executions/e0100000-0000-4000-8000-000000000002')
      .set('Cookie', headers.Cookie)
      .expect(200);
    expect(calls[1]).toEqual(['e0100000-0000-4000-8000-000000000002', userId]);
  });
  it('mirrors the quota retry hint in the Retry-After header', async () => {
    limited = true;
    const response = await post().send({ sourceCode: 'pass' }).expect(429);
    expect(response.body).toEqual({
      statusCode: 429,
      message: 'Aguarde.',
      error: 'Too Many Requests',
      retryAfterSeconds: 13,
    });
    expect(response.headers['retry-after']).toBe('13');
  });
  it.each([
    {},
    { sourceCode: '' },
    { sourceCode: ' ' },
    { sourceCode: 1 },
    { sourceCode: 'x'.repeat(20001) },
    { sourceCode: 'pass', language: 'ruby' },
    { sourceCode: 'pass', language: null },
    { sourceCode: 'pass', stdin: null },
    { sourceCode: 'pass', expectedOutput: null },
    { sourceCode: 'pass', stdin: 'x'.repeat(10001) },
  ])('rejects invalid input before dispatch', async (input) => {
    await post().send(input).expect(400);
    expect(calls).toHaveLength(0);
  });
  it.each([
    'language_id',
    'enable_network',
    'cpu_time_limit',
    'callback_url',
    'judgeToken',
    'userId',
  ])('rejects client-controlled internal parameter %s', async (key) => {
    await post()
      .send({ sourceCode: 'pass', [key]: 'injected' })
      .expect(400);
    expect(calls).toHaveLength(0);
  });
  it('validates the public UUID before reading or contacting the engine', async () => {
    await request(app.getHttpServer())
      .get('/api/executions/not-a-uuid')
      .set('Cookie', headers.Cookie)
      .expect(400);
    expect(calls).toHaveLength(0);
  });
});
