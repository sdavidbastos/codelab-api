import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { csrfToken, type AuthRequest, type SessionUser } from '../src/modules/auth/auth-http.js';
import { ActivitiesService } from '../src/modules/activities/activities.service.js';
import { configureHttp } from '../src/setup-http.js';

describe('B09 activity transport and actual session/role/CSRF guards (service simulated)', () => {
  let app: INestApplication;
  let calls: unknown[][] = [];
  let role: SessionUser['role'] = 'TEACHER';
  const id = 'a0000000-0000-4000-8000-000000000001';
  const actorId = 'a0000000-0000-4000-8000-000000000002';
  const versionId = 'a0000000-0000-4000-8000-000000000003';
  const token = 'e'.repeat(64);
  const headers = { Cookie: `codelab_session=${token}`, 'X-CSRF-Token': csrfToken(token) };
  const listPath = `/api/classrooms/${id}/activities`;
  const detailPath = `/api/activities/${id}`;
  const input = {
    title: 'Atividade Python',
    questionVersionId: versionId,
    description: 'Orientação pública.',
  };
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
      .overrideProvider(ActivitiesService)
      .useValue({
        create: record('create'),
        list: record('list'),
        get: record('get'),
        open: record('open'),
        close: record('close'),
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

  it('creates a draft from a classroom path and explicit version UUID, trimming only the title', async () => {
    await request(app.getHttpServer())
      .post(listPath)
      .set(headers)
      .send({ ...input, title: '  Atividade Python  ', description: ' ação 👩🏽‍💻 \n' })
      .expect(201);
    expect(calls).toEqual([['create', id, { ...input, description: ' ação 👩🏽‍💻 \n' }, actorId]]);
  });
  it.each([
    { title: null },
    { title: '  ' },
    { title: 'ab' },
    { title: 'a'.repeat(161) },
    { title: 'invalid\nname' },
    { description: null },
    { description: 5 },
    { description: 'a'.repeat(5001) },
    { questionVersionId: null },
    { questionVersionId: 'invalid' },
    { questionVersionId: 2 },
    { classroomId: id },
    { teacherId: actorId },
    { authorId: actorId },
    { studentId: actorId },
    { status: 'OPEN' },
    { openedAt: new Date().toISOString() },
    { closedAt: new Date().toISOString() },
    { questionId: id },
    { testCases: [] },
    { sourceCode: 'print(7)' },
  ])('rejects malformed/internal creation fields %j', async (patch) => {
    await request(app.getHttpServer())
      .post(listPath)
      .set(headers)
      .send({ ...input, ...patch })
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('requires title and version on creation', async () => {
    await request(app.getHttpServer()).post(listPath).set(headers).send({}).expect(400);
    await request(app.getHttpServer())
      .post(listPath)
      .set(headers)
      .send({ title: input.title })
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('allows both roles to read with identity passed to the application policy', async () => {
    const client = request(app.getHttpServer());
    await client
      .get(listPath + '?page=2&pageSize=3&status=OPEN&search=%20A%C3%A7%C3%A3o%20')
      .set(headers)
      .expect(200);
    expect(calls).toEqual([
      ['list', id, { page: 2, pageSize: 3, status: 'OPEN', search: 'Ação' }, user()],
    ]);
    calls = [];
    role = 'STUDENT';
    await client.get(detailPath).set(headers).expect(200);
    expect(calls).toEqual([['get', id, user()]]);
  });
  it.each([
    'page=0',
    'page=1000001',
    'pageSize=51',
    'status=UNKNOWN',
    'teacherId=injected',
    'studentId=injected',
    'includeHidden=true',
  ])('rejects invalid/extra list query %s', async (query) => {
    await request(app.getHttpServer())
      .get(listPath + '?' + query)
      .set(headers)
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('opens/closes explicitly without body and never takes lifecycle data from the client', async () => {
    await request(app.getHttpServer())
      .post(detailPath + '/open')
      .set(headers)
      .expect(200);
    await request(app.getHttpServer())
      .post(detailPath + '/close')
      .set(headers)
      .expect(200);
    expect(calls).toEqual([
      ['open', id, actorId],
      ['close', id, actorId],
    ]);
    calls = [];
    await request(app.getHttpServer())
      .post(detailPath + '/open')
      .set(headers)
      .send({ status: 'OPEN' })
      .expect(400);
    await request(app.getHttpServer())
      .post(detailPath + '/close')
      .set(headers)
      .send({ closedAt: new Date() })
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('denies students all three authoring actions before invoking the service', async () => {
    role = 'STUDENT';
    await request(app.getHttpServer()).post(listPath).set(headers).send(input).expect(403);
    await request(app.getHttpServer())
      .post(detailPath + '/open')
      .set(headers)
      .expect(403);
    await request(app.getHttpServer())
      .post(detailPath + '/close')
      .set(headers)
      .expect(403);
    expect(calls).toEqual([]);
  });
  it('requires session and CSRF for every write', async () => {
    const client = request(app.getHttpServer());
    for (const path of [listPath, detailPath + '/open', detailPath + '/close']) {
      await client.post(path).send(input).expect(401);
      await client.post(path).set('Cookie', headers.Cookie).send(input).expect(403);
    }
    await client.get(listPath).expect(401);
    await client.get(detailPath).expect(401);
    expect(calls).toEqual([]);
  });
  it('rejects malformed classroom/activity IDs before database access', async () => {
    const client = request(app.getHttpServer());
    await client.post('/api/classrooms/invalid/activities').set(headers).send(input).expect(400);
    await client.get('/api/classrooms/invalid/activities').set(headers).expect(400);
    await client.get('/api/activities/invalid').set(headers).expect(400);
    await client.post('/api/activities/invalid/open').set(headers).expect(400);
    await client.post('/api/activities/invalid/close').set(headers).expect(400);
    expect(calls).toEqual([]);
  });
  it('marks authorized responses and rejected requests no-store', async () => {
    const allowed = await request(app.getHttpServer()).get(detailPath).set(headers).expect(200);
    const rejected = await request(app.getHttpServer()).get(listPath).expect(401);
    for (const response of [allowed, rejected]) {
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['pragma']).toBe('no-cache');
    }
  });
});
