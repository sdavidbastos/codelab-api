import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { csrfToken, type AuthRequest, type SessionUser } from '../src/modules/auth/auth-http.js';
import { QuestionsService } from '../src/modules/questions/questions.service.js';
import { configureHttp } from '../src/setup-http.js';

describe('B07 version/limit transport and actual guards (service simulated)', () => {
  let app: INestApplication;
  let calls: unknown[][] = [];
  let role: SessionUser['role'] = 'TEACHER';
  const id = '80000000-0000-4000-8000-000000000001';
  const authorId = '80000000-0000-4000-8000-000000000002';
  const token = 'e'.repeat(64);
  const headers = { Cookie: `codelab_session=${token}`, 'X-CSRF-Token': csrfToken(token) };
  const path = `/api/questions/${id}`;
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
        openDraft: record('draft'),
        listVersions: record('versions'),
        getVersion: record('version'),
        publish: record('publish'),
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

  it('accepts bounded integer limits with explicit units and derives authorship from the session', async () => {
    const input = {
      ...base,
      cpuTimeLimitSeconds: 1,
      wallTimeLimitSeconds: 3,
      memoryLimitKb: 64000,
    };
    await request(app.getHttpServer()).post('/api/questions').set(headers).send(input).expect(201);
    await request(app.getHttpServer())
      .patch(path)
      .set(headers)
      .send({ memoryLimitKb: 32000 })
      .expect(200);
    expect(calls).toEqual([
      ['create', input, authorId],
      ['update', id, { memoryLimitKb: 32000 }, authorId],
    ]);
  });
  it.each([
    { cpuTimeLimitSeconds: 0 },
    { cpuTimeLimitSeconds: 3 },
    { cpuTimeLimitSeconds: 1.5 },
    { cpuTimeLimitSeconds: '1' },
    { cpuTimeLimitSeconds: null },
    { wallTimeLimitSeconds: 0 },
    { wallTimeLimitSeconds: 6 },
    { wallTimeLimitSeconds: '5' },
    { wallTimeLimitSeconds: null },
    { memoryLimitKb: 16383 },
    { memoryLimitKb: 128001 },
    { memoryLimitKb: 64000.5 },
    { memoryLimitKb: '64000' },
    { memoryLimitKb: null },
    { latestVersionNumber: 99 },
    { versions: [] },
    { versionNumber: 1 },
    { enable_network: true },
    { cpu_time_limit: 99 },
  ])('rejects unsafe limits and internal version/executor fields', async (fields) => {
    await request(app.getHttpServer())
      .post('/api/questions')
      .set(headers)
      .send({ ...base, ...fields })
      .expect(400);
    await request(app.getHttpServer()).patch(path).set(headers).send(fields).expect(400);
    expect(calls).toEqual([]);
  });
  it('opens a draft without client-controlled snapshot fields', async () => {
    await request(app.getHttpServer())
      .post(path + '/draft')
      .set(headers)
      .expect(200);
    expect(calls).toEqual([['draft', id, authorId]]);
    calls = [];
    await request(app.getHttpServer())
      .post(path + '/draft')
      .set(headers)
      .send({ title: 'Injected' })
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('parses version numbers and bounded pagination', async () => {
    await request(app.getHttpServer())
      .get(path + '/versions/2')
      .set(headers)
      .expect(200);
    await request(app.getHttpServer())
      .get(path + '/versions?page=2&pageSize=3')
      .set(headers)
      .expect(200);
    expect(calls).toEqual([
      ['version', id, 2, authorId],
      ['versions', id, { page: 2, pageSize: 3 }, authorId],
    ]);
  });
  it.each(['0', '-1', '1.0', '1e1', '2147483648', 'bad', '0001'])(
    'rejects invalid version number %s',
    async (value) => {
      await request(app.getHttpServer())
        .get(path + '/versions/' + value)
        .set(headers)
        .expect(400);
      expect(calls).toEqual([]);
    },
  );
  it.each(['page=0', 'pageSize=51', 'authorId=injected', 'status=DRAFT', 'search=private'])(
    'rejects invalid version queries %s',
    async (query) => {
      await request(app.getHttpServer())
        .get(path + '/versions?' + query)
        .set(headers)
        .expect(400);
      expect(calls).toEqual([]);
    },
  );
  it('validates UUID before version access', async () => {
    await request(app.getHttpServer())
      .get('/api/questions/invalid/versions/1')
      .set(headers)
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/questions/invalid/draft')
      .set(headers)
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('requires a teacher session for all version and draft routes', async () => {
    const client = request(app.getHttpServer());
    for (const pending of [
      client.post(path + '/draft'),
      client.get(path + '/versions'),
      client.get(path + '/versions/1'),
    ])
      await pending.expect(401);
    role = 'STUDENT';
    for (const pending of [
      client.post(path + '/draft'),
      client.get(path + '/versions'),
      client.get(path + '/versions/1'),
    ])
      await pending.set(headers).expect(403);
    expect(calls).toEqual([]);
  });
  it('requires CSRF for opening a draft and publishing', async () => {
    await request(app.getHttpServer())
      .post(path + '/draft')
      .set('Cookie', headers.Cookie)
      .expect(403);
    await request(app.getHttpServer())
      .post(path + '/publish')
      .set('Cookie', headers.Cookie)
      .expect(403);
    expect(calls).toEqual([]);
  });
});
