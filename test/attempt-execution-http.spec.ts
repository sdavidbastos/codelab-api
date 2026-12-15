import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { csrfToken, type AuthRequest, type SessionUser } from '../src/modules/auth/auth-http.js';
import { AttemptExecutionService } from '../src/modules/attempts/attempt-execution.service.js';
import { configureHttp } from '../src/setup-http.js';

describe('B12 dispatch/evaluation HTTP and real guards (application simulated)', () => {
  let app: INestApplication;
  let calls: unknown[][] = [];
  let role: SessionUser['role'] = 'STUDENT';
  const id = 'b1200000-0000-4000-8000-000000000001';
  const actorId = 'b1200000-0000-4000-8000-000000000002';
  const token = 'c'.repeat(64);
  const headers = { Cookie: `codelab_session=${token}`, 'X-CSRF-Token': csrfToken(token) };
  const dispatch = `/api/attempts/${id}/dispatch`,
    evaluation = `/api/attempts/${id}/evaluation`;
  const user = () => ({ id: actorId, name: 'Synthetic actor', email: 'actor@example.test', role });
  const record =
    (name: string) =>
    async (...args: unknown[]) => {
      calls.push([name, ...args]);
      return { attemptId: id };
    };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(AuthService)
      .useValue({
        resolve: async (req: AuthRequest) =>
          req.headers.cookie === headers.Cookie
            ? { token, tokenHash: 'f'.repeat(64), expiresAt: new Date('2030-01-01'), user: user() }
            : null,
        checkRequestOrigin: () => {},
      })
      .overrideProvider(AttemptExecutionService)
      .useValue({ dispatch: record('dispatch'), get: record('get') })
      .compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
  });
  beforeEach(() => {
    calls = [];
    role = 'STUDENT';
  });
  afterAll(async () => {
    await app.close();
  });

  it('dispatches without client-controlled code, state or version, with the authenticated actor', async () => {
    await request(app.getHttpServer()).post(dispatch).set(headers).expect(200);
    expect(calls).toEqual([['dispatch', id, user()]]);
  });
  it.each([
    'sourceCode',
    'requestId',
    'studentId',
    'versionId',
    'runId',
    'judgeToken',
    'state',
    'testCases',
    'retry',
    'force',
  ])('rejects injected dispatch field %s', async (field) => {
    await request(app.getHttpServer())
      .post(dispatch)
      .set(headers)
      .send({ [field]: 'injected' })
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('denies teacher dispatch before invoking the application', async () => {
    role = 'TEACHER';
    await request(app.getHttpServer()).post(dispatch).set(headers).expect(403);
    expect(calls).toEqual([]);
  });
  it('requires session/CSRF on dispatch and session on evaluation', async () => {
    await request(app.getHttpServer()).post(dispatch).expect(401);
    await request(app.getHttpServer()).post(dispatch).set('Cookie', headers.Cookie).expect(403);
    await request(app.getHttpServer()).get(evaluation).expect(401);
    expect(calls).toEqual([]);
  });
  it('allows both read roles and passes identity to the resource policy', async () => {
    for (const nextRole of ['STUDENT', 'TEACHER'] as const) {
      role = nextRole;
      await request(app.getHttpServer()).get(evaluation).set(headers).expect(200);
      expect(calls.at(-1)).toEqual(['get', id, user()]);
    }
  });
  it('validates path UUIDs before database access', async () => {
    await request(app.getHttpServer())
      .post('/api/attempts/invalid/dispatch')
      .set(headers)
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/attempts/invalid/evaluation')
      .set(headers)
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('marks accepted and rejected transport responses no-store', async () => {
    const accepted = await request(app.getHttpServer()).post(dispatch).set(headers).expect(200);
    const rejected = await request(app.getHttpServer()).get(evaluation).expect(401);
    for (const response of [accepted, rejected]) {
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['pragma']).toBe('no-cache');
    }
  });
});
