import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import type { AuthRequest, SessionUser } from '../src/modules/auth/auth-http.js';
import { AttemptResultsService } from '../src/modules/attempts/attempt-results.service.js';
import { configureHttp } from '../src/setup-http.js';

describe('B13 result/history/progress HTTP validation with real session/role guards', () => {
  let app: INestApplication;
  let role: SessionUser['role'] = 'STUDENT';
  let calls: unknown[][] = [];
  const id = 'b1300000-0000-4000-8000-000000000001',
    actorId = 'b1300000-0000-4000-8000-000000000002';
  const cookie = 'codelab_session=' + 'd'.repeat(64);
  const user = () => ({
    id: actorId,
    role,
    name: 'Synthetic actor',
    email: 'synthetic@example.test',
  });
  const paths = {
    results: `/api/attempts/${id}/results`,
    run: `/api/attempts/${id}/runs/2/results`,
    own: `/api/activities/${id}/attempts`,
    teacher: `/api/classrooms/${id}/attempts`,
    progress: `/api/activities/${id}/progress`,
  };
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
          req.headers.cookie === cookie
            ? {
                token: 'd'.repeat(64),
                tokenHash: 'e'.repeat(64),
                expiresAt: new Date('2030-01-01'),
                user: user(),
              }
            : null,
        checkRequestOrigin: () => {},
      })
      .overrideProvider(AttemptResultsService)
      .useValue({
        results: record('results'),
        ownHistory: record('own'),
        teacherHistory: record('teacher'),
        progress: record('progress'),
      })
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
  it('reads current/historical runs with authenticated identity and no CSRF requirement on GET', async () => {
    await request(app.getHttpServer()).get(paths.results).set('Cookie', cookie).expect(200);
    await request(app.getHttpServer()).get(paths.run).set('Cookie', cookie).expect(200);
    expect(calls).toEqual([
      ['results', id, user()],
      ['results', id, user(), 2],
    ]);
  });
  it('uses bounded own history pagination without a client-controlled student identity', async () => {
    await request(app.getHttpServer())
      .get(paths.own + '?page=2&pageSize=3')
      .set('Cookie', cookie)
      .expect(200);
    expect(calls).toEqual([['own', id, { page: 2, pageSize: 3 }, user()]]);
  });
  it('forwards only declared teacher filters and the teacher from the session', async () => {
    role = 'TEACHER';
    await request(app.getHttpServer())
      .get(paths.teacher + `?activityId=${id}&studentId=${actorId}&attemptId=${id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(calls[0]).toEqual([
      'teacher',
      id,
      { page: 1, pageSize: 20, activityId: id, studentId: actorId, attemptId: id },
      actorId,
    ]);
    await request(app.getHttpServer())
      .get(paths.progress + `?category=NO_SUBMISSION&studentId=${actorId}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(calls[1]).toEqual([
      'progress',
      id,
      { page: 1, pageSize: 20, category: 'NO_SUBMISSION', studentId: actorId },
      actorId,
    ]);
  });
  it.each([
    'page=0',
    'pageSize=51',
    'studentId=injected',
    'fields=*',
    'includeHidden=true',
    'sort=best',
    'at=2026-01-01',
  ])('rejects unsupported own history query %s', async (query) => {
    await request(app.getHttpServer())
      .get(paths.own + '?' + query)
      .set('Cookie', cookie)
      .expect(400);
    expect(calls).toEqual([]);
  });
  it.each(['fields=*', 'includeHidden=true', 'studentId=injected'])(
    'cannot widen result selection using %s',
    async (query) => {
      for (const path of [paths.results, paths.run])
        await request(app.getHttpServer())
          .get(path + '?' + query)
          .set('Cookie', cookie)
          .expect(400);
      expect(calls).toEqual([]);
    },
  );
  it.each([
    'pageSize=51',
    'studentId=invalid',
    'activityId=invalid',
    'attemptId=invalid',
    'teacherId=forged',
    'fields=*',
  ])('rejects invalid teacher query %s', async (query) => {
    role = 'TEACHER';
    await request(app.getHttpServer())
      .get(paths.teacher + '?' + query)
      .set('Cookie', cookie)
      .expect(400);
    expect(calls).toEqual([]);
  });
  it.each([
    'category=MEMORY',
    'category=best',
    'studentId=invalid',
    'includeRevoked=true',
    'at=2026-01-01',
  ])('rejects unsupported report query %s', async (query) => {
    role = 'TEACHER';
    await request(app.getHttpServer())
      .get(paths.progress + '?' + query)
      .set('Cookie', cookie)
      .expect(400);
    expect(calls).toEqual([]);
  });
  it.each(['0', '-1', '1.5', 'abc', '2147483648'])(
    'rejects invalid run number %s',
    async (number) => {
      await request(app.getHttpServer())
        .get(`/api/attempts/${id}/runs/${number}/results`)
        .set('Cookie', cookie)
        .expect(400);
      expect(calls).toEqual([]);
    },
  );
  it('requires session on every route and enforces teacher/student list roles', async () => {
    for (const path of Object.values(paths))
      await request(app.getHttpServer()).get(path).expect(401);
    for (const path of [paths.teacher, paths.progress])
      await request(app.getHttpServer()).get(path).set('Cookie', cookie).expect(403);
    role = 'TEACHER';
    await request(app.getHttpServer()).get(paths.own).set('Cookie', cookie).expect(403);
    expect(calls).toEqual([]);
  });
  it('keeps results and rejected queries out of caches', async () => {
    const allowed = await request(app.getHttpServer())
      .get(paths.results)
      .set('Cookie', cookie)
      .expect(200);
    const denied = await request(app.getHttpServer()).get(paths.progress).expect(401);
    for (const response of [allowed, denied]) {
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['pragma']).toBe('no-cache');
    }
  });
});
