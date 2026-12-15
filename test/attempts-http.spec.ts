import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { csrfToken, type AuthRequest, type SessionUser } from '../src/modules/auth/auth-http.js';
import { AttemptsService } from '../src/modules/attempts/attempts.service.js';
import { configureHttp } from '../src/setup-http.js';

describe('B11 attempt transport with real session/CSRF guards and simulated application', () => {
  let app: INestApplication;
  let calls: unknown[][] = [];
  let role: SessionUser['role'] = 'STUDENT';
  const id = 'b1100000-0000-4000-8000-000000000001';
  const actorId = 'b1100000-0000-4000-8000-000000000002';
  const token = 'b'.repeat(64);
  const headers = { Cookie: `codelab_session=${token}`, 'X-CSRF-Token': csrfToken(token) };
  const path = `/api/activities/${id}/attempts`;
  const detail = `/api/attempts/${id}`;
  const input = { requestId: id, sourceCode: '  # ação 👩🏽‍💻\nprint(input())\n' };
  const user = () => ({ id: actorId, name: 'Synthetic actor', email: 'actor@example.test', role });
  const record =
    (name: string) =>
    async (...args: unknown[]) => {
      calls.push([name, ...args]);
      return { id };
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
      .overrideProvider(AttemptsService)
      .useValue({ create: record('create'), get: record('get') })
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

  it('preserves code and derives the student exclusively from the authenticated session', async () => {
    await request(app.getHttpServer()).post(path).set(headers).send(input).expect(201);
    expect(calls).toEqual([['create', id, input, actorId]]);
  });
  it.each([
    { requestId: null },
    { requestId: 'invalid' },
    { requestId: 2 },
    { sourceCode: null },
    { sourceCode: 2 },
    { sourceCode: '' },
    { sourceCode: ' \n\t' },
    { sourceCode: 'x'.repeat(20001) },
    { sourceCode: '👩'.repeat(10001) },
    { sourceCode: '\ud800' },
    { sourceCode: 'print(1)\u0000' },
    { studentId: actorId },
    { enrollmentId: id },
    { classroomId: id },
    { activityId: id },
    { questionVersionId: id },
    { language: 'python3' },
    { testCases: [] },
    { stdin: 'hidden' },
    { expectedOutput: 'private' },
    { judgeToken: id },
    { state: 'COMPLETED' },
    { result: {} },
    { runId: id },
    { createdAt: new Date().toISOString() },
  ])('rejects invalid or server-controlled fields %j', async (patch) => {
    await request(app.getHttpServer())
      .post(path)
      .set(headers)
      .send({ ...input, ...patch })
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('requires both code and request identity', async () => {
    for (const body of [{}, { sourceCode: 'print(1)' }, { requestId: id }]) {
      await request(app.getHttpServer()).post(path).set(headers).send(body).expect(400);
    }
    expect(calls).toEqual([]);
  });
  it('passes both read roles to the resource policy but forbids teacher acceptance', async () => {
    for (const nextRole of ['STUDENT', 'TEACHER'] as const) {
      role = nextRole;
      await request(app.getHttpServer()).get(detail).set(headers).expect(200);
      expect(calls.at(-1)).toEqual(['get', id, user()]);
    }
    calls = [];
    await request(app.getHttpServer()).post(path).set(headers).send(input).expect(403);
    expect(calls).toEqual([]);
  });
  it('requires session and CSRF, with no-store even on rejection', async () => {
    await request(app.getHttpServer()).post(path).send(input).expect(401);
    await request(app.getHttpServer())
      .post(path)
      .set('Cookie', headers.Cookie)
      .send(input)
      .expect(403);
    const rejected = await request(app.getHttpServer()).get(detail).expect(401);
    const allowed = await request(app.getHttpServer()).get(detail).set(headers).expect(200);
    for (const response of [allowed, rejected]) {
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['pragma']).toBe('no-cache');
    }
    expect(calls).toEqual([['get', id, user()]]);
  });
  it('validates path UUIDs and provides no edit/delete or public re-evaluation commands', async () => {
    await request(app.getHttpServer())
      .post('/api/activities/invalid/attempts')
      .set(headers)
      .send(input)
      .expect(400);
    await request(app.getHttpServer()).get('/api/attempts/invalid').set(headers).expect(400);
    await request(app.getHttpServer()).patch(detail).set(headers).send(input).expect(404);
    await request(app.getHttpServer()).delete(detail).set(headers).expect(404);
    await request(app.getHttpServer())
      .post(detail + '/runs')
      .set(headers)
      .send({})
      .expect(404);
    expect(calls).toEqual([]);
  });
});
