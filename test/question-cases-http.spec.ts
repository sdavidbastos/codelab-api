import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { csrfToken, type AuthRequest, type SessionUser } from '../src/modules/auth/auth-http.js';
import { QuestionsService } from '../src/modules/questions/questions.service.js';
import { configureHttp } from '../src/setup-http.js';

describe('B08 authoring/preview transport and real guards (service simulated)', () => {
  let app: INestApplication;
  let calls: unknown[][] = [];
  let role: SessionUser['role'] = 'TEACHER';
  const id = '90000000-0000-4000-8000-000000000001';
  const authorId = '90000000-0000-4000-8000-000000000002';
  const token = 'e'.repeat(64);
  const headers = { Cookie: `codelab_session=${token}`, 'X-CSRF-Token': csrfToken(token) };
  const preview = `/api/questions/${id}/versions/1/preview`;
  const base = { title: 'Soma de inteiros', statement: 'Leia dois inteiros e imprima sua soma.' };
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
            ? {
                token,
                tokenHash: 'f'.repeat(64),
                expiresAt: new Date('2030-01-01'),
                user: {
                  id: authorId,
                  name: 'Synthetic teacher',
                  email: 'teacher@example.test',
                  role,
                },
              }
            : null,
        checkRequestOrigin: () => {},
      })
      .overrideProvider(QuestionsService)
      .useValue({
        create: record('create'),
        update: record('update'),
        previewVersion: record('preview'),
      })
      .compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
  });
  beforeEach(() => {
    calls = [];
    role = 'TEACHER';
  });
  afterAll(async () => {
    await app.close();
  });
  it('accepts explicit visibility and the supported comparator without assigning defaults in transport', async () => {
    const input = {
      ...base,
      comparisonPolicy: 'judge0_text_rstrip_v1',
      testCases: [
        { visibility: 'PUBLIC', stdin: '', expectedOutput: '' },
        { visibility: 'HIDDEN', stdin: '9', expectedOutput: '18' },
      ],
    };
    await request(app.getHttpServer()).post('/api/questions').set(headers).send(input).expect(201);
    expect(calls).toEqual([['create', input, authorId]]);
  });
  it.each([
    { visibility: null },
    { visibility: true },
    { visibility: 'hidden' },
    { visibility: 'STUDENT' },
    { hidden: true },
    { weight: 10 },
    { id: 'injected' },
    { position: 1 },
    { stdout: 'private' },
  ])(
    'rejects invalid visibility and internal case fields %j without echoing private values',
    async (fields) => {
      const cases = {
        testCases: [
          { stdin: 'B08-private-marker', expectedOutput: 'B08-private-marker', ...fields },
        ],
      };
      for (const pending of [
        request(app.getHttpServer())
          .post('/api/questions')
          .send({ ...base, ...cases }),
        request(app.getHttpServer()).patch(`/api/questions/${id}`).send(cases),
      ]) {
        const response = await pending.set(headers).expect(400);
        expect(JSON.stringify(response.body)).not.toContain('B08-private-marker');
        expect(response.headers['cache-control']).toBe('no-store');
      }
      expect(calls).toEqual([]);
    },
  );
  it.each([null, 'exact', '', 1, {}, ['judge0_text_rstrip_v1']])(
    'rejects unsupported comparator %j',
    async (comparisonPolicy) => {
      await request(app.getHttpServer())
        .post('/api/questions')
        .set(headers)
        .send({ ...base, comparisonPolicy })
        .expect(400);
      await request(app.getHttpServer())
        .patch(`/api/questions/${id}`)
        .set(headers)
        .send({ comparisonPolicy })
        .expect(400);
      expect(calls).toEqual([]);
    },
  );
  it('authorizes preview by teacher identity and keeps it out of caches', async () => {
    const response = await request(app.getHttpServer()).get(preview).set(headers).expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(calls).toEqual([['preview', id, 1, authorId]]);
  });
  it('requires a teacher session for preview and CSRF for hidden case mutation', async () => {
    await request(app.getHttpServer()).get(preview).expect(401);
    role = 'STUDENT';
    await request(app.getHttpServer()).get(preview).set(headers).expect(403);
    await request(app.getHttpServer())
      .post('/api/questions')
      .set(headers)
      .send({ ...base, testCases: [] })
      .expect(403);
    role = 'TEACHER';
    await request(app.getHttpServer())
      .patch(`/api/questions/${id}`)
      .set('Cookie', headers.Cookie)
      .send({ testCases: [] })
      .expect(403);
    expect(calls).toEqual([]);
  });
  it.each(['0', '01', '2147483648', '1e1', 'invalid'])(
    'rejects invalid preview version %s',
    async (number) => {
      await request(app.getHttpServer())
        .get(`/api/questions/${id}/versions/${number}/preview`)
        .set(headers)
        .expect(400);
      expect(calls).toEqual([]);
    },
  );
});
