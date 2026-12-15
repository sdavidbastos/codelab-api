import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { csrfToken, type AuthRequest, type SessionUser } from '../src/modules/auth/auth-http.js';
import { ClassroomsService } from '../src/modules/classrooms/classrooms.service.js';
import { EnrollmentsService } from '../src/modules/classrooms/enrollments.service.js';
import { configureHttp } from '../src/setup-http.js';

// Runtime DTOs, routing and actual SessionGuard; database services are simulated.
describe('B06 classroom/enrollment HTTP contract (services simulated)', () => {
  let app: INestApplication;
  let role: SessionUser['role'] = 'TEACHER';
  let calls: unknown[][] = [];
  const id = '60000000-0000-4000-8000-000000000001';
  const studentId = '60000000-0000-4000-8000-000000000002';
  const teacherId = '60000000-0000-4000-8000-000000000003';
  const token = 'c'.repeat(64);
  const headers = { Cookie: `codelab_session=${token}`, 'X-CSRF-Token': csrfToken(token) };
  const user = (): SessionUser => ({
    id: teacherId,
    name: 'Synthetic actor',
    email: 'actor@example.test',
    role,
  });
  const endpoint = `/api/classrooms/${id}`;
  const roster = endpoint + '/enrollments';
  const record =
    (operation: string, response: unknown) =>
    async (...args: unknown[]) => {
      calls.push([operation, ...args]);
      return response;
    };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(AuthService)
      .useValue({
        resolve: async (req: AuthRequest) =>
          req.headers.cookie === headers.Cookie
            ? { token, tokenHash: 'd'.repeat(64), expiresAt: new Date('2030-01-01'), user: user() }
            : null,
        checkRequestOrigin: () => {},
      })
      .overrideProvider(ClassroomsService)
      .useValue({
        create: record('create', { id }),
        list: record('list', { items: [], total: 0 }),
        get: record('get', { id }),
        update: record('update', { id }),
      })
      .overrideProvider(EnrollmentsService)
      .useValue({
        enroll: record('enroll', { id: studentId }),
        list: record('roster', { items: [], total: 0 }),
        revoke: record('revoke', undefined),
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

  it('trims only the classroom name and takes responsibility from the session', async () => {
    await request(app.getHttpServer())
      .post('/api/classrooms')
      .set(headers)
      .send({ name: '  LP1 — 2026.2  ', description: ' texto 👩🏽‍💻 \n' })
      .expect(201);
    expect(calls).toEqual([
      ['create', { name: 'LP1 — 2026.2', description: ' texto 👩🏽‍💻 \n' }, teacherId],
    ]);
  });
  it.each([
    {},
    { name: null },
    { name: '  ' },
    { name: 'ab' },
    { name: 'a'.repeat(121) },
    { name: 'new\nline' },
    { name: 'Valid class', description: null },
    { name: 'Valid class', description: 'a'.repeat(2001) },
    { name: 'Valid class', teacherId: studentId },
    { name: 'Valid class', id },
    { name: 'Valid class', role: 'TEACHER' },
    { name: 'Valid class', enrollments: [] },
  ])('rejects invalid creation or client-controlled fields', async (body) => {
    await request(app.getHttpServer()).post('/api/classrooms').set(headers).send(body).expect(400);
    expect(calls).toEqual([]);
  });
  it('accepts a partial update and preserves an empty description', async () => {
    await request(app.getHttpServer())
      .patch(endpoint)
      .set(headers)
      .send({ description: '' })
      .expect(200);
    expect(calls).toEqual([['update', id, { description: '' }, teacherId]]);
  });
  it.each([{ name: null }, { description: null }, { name: 'a' }, { teacherId }, { studentId }])(
    'rejects invalid update fields',
    async (body) => {
      await request(app.getHttpServer()).patch(endpoint).set(headers).send(body).expect(400);
      expect(calls).toEqual([]);
    },
  );
  it('normalizes the enrollment email without accepting an actor or target ID in the body', async () => {
    await request(app.getHttpServer())
      .post(roster)
      .set(headers)
      .send({ email: '  STUDENT@example.test ' })
      .expect(201);
    expect(calls).toEqual([['enroll', id, { email: 'student@example.test' }, teacherId]]);
  });
  it.each([
    {},
    { email: 'bad' },
    { email: null },
    { email: ['s@example.test'] },
    { email: 's@example.test', studentId },
    { email: 's@example.test', teacherId },
    { email: 's@example.test', classroomId: id },
    { email: 's@example.test', revokedAt: null },
  ])('rejects invalid enrollment fields', async (body) => {
    await request(app.getHttpServer()).post(roster).set(headers).send(body).expect(400);
    expect(calls).toEqual([]);
  });
  it('bounds pagination and passes the authenticated actor for classroom scoping', async () => {
    role = 'STUDENT';
    await request(app.getHttpServer())
      .get('/api/classrooms?page=2&pageSize=5&search=%20LP1%20')
      .set(headers)
      .expect(200);
    expect(calls).toEqual([['list', { page: 2, pageSize: 5, search: 'LP1' }, user()]]);
    calls = [];
    await request(app.getHttpServer()).get(endpoint).set(headers).expect(200);
    expect(calls).toEqual([['get', id, user()]]);
  });
  it.each([
    'page=0',
    'pageSize=51',
    'page=1.5',
    'search=' + 'a'.repeat(101),
    'teacherId=injected',
    'studentId=injected',
    'role=TEACHER',
  ])('rejects invalid classroom query %s', async (query) => {
    await request(app.getHttpServer())
      .get('/api/classrooms?' + query)
      .set(headers)
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('validates roster pagination and both revocation IDs', async () => {
    await request(app.getHttpServer())
      .get(roster + '?page=2&pageSize=1')
      .set(headers)
      .expect(200);
    await request(app.getHttpServer())
      .delete(roster + '/' + studentId)
      .set(headers)
      .expect(204);
    expect(calls).toEqual([
      ['roster', id, { page: 2, pageSize: 1 }, teacherId],
      ['revoke', id, studentId, teacherId],
    ]);
    calls = [];
    await request(app.getHttpServer())
      .get(roster + '?studentId=injected')
      .set(headers)
      .expect(400);
    await request(app.getHttpServer())
      .get(roster + '?pageSize=51')
      .set(headers)
      .expect(400);
    await request(app.getHttpServer()).get('/api/classrooms/invalid').set(headers).expect(400);
    await request(app.getHttpServer())
      .post('/api/classrooms/invalid/enrollments')
      .set(headers)
      .send({ email: 's@example.test' })
      .expect(400);
    await request(app.getHttpServer())
      .delete(roster + '/invalid')
      .set(headers)
      .expect(400);
    expect(calls).toEqual([]);
  });
  it('requires a session on every route, including nested resources', async () => {
    const client = request(app.getHttpServer());
    for (const pending of [
      client.post('/api/classrooms'),
      client.get('/api/classrooms'),
      client.get(endpoint),
      client.patch(endpoint),
      client.post(roster),
      client.get(roster),
      client.delete(roster + '/' + studentId),
    ]) {
      await pending.expect(401);
    }
    expect(calls).toEqual([]);
  });
  it('requires teacher role for every administration endpoint', async () => {
    role = 'STUDENT';
    const client = request(app.getHttpServer());
    for (const pending of [
      client.post('/api/classrooms'),
      client.patch(endpoint),
      client.post(roster),
      client.get(roster),
      client.delete(roster + '/' + studentId),
    ]) {
      await pending.set(headers).expect(403);
    }
    expect(calls).toEqual([]);
  });
  it('requires CSRF for every mutation before calling the services', async () => {
    const client = request(app.getHttpServer());
    for (const pending of [
      client.post('/api/classrooms'),
      client.patch(endpoint),
      client.post(roster),
      client.delete(roster + '/' + studentId),
    ]) {
      await pending.set('Cookie', headers.Cookie).expect(403);
    }
    expect(calls).toEqual([]);
  });
});
