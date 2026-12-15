import 'reflect-metadata';
import { deleteQuestionFixtures } from '../helpers/questions.js';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { tokenHash } from '../../src/modules/auth/auth-http.js';
import { AUTH_LIMITS } from '../../src/modules/auth/auth.service.js';
import { PasswordService } from '../../src/modules/users/password.service.js';
import { configureHttp } from '../../src/setup-http.js';
import { responseCookie, sessionClient, testPassword, type TestSession } from '../helpers/auth.js';
import { assertResponse } from '../helpers/contracts.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
const testUrl = validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('B05 sessions and authorization with disposable PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let student: { id: string; email: string };
  let teacher: { id: string; email: string };
  let otherTeacher: { id: string; email: string };
  const users: string[] = [];
  const questions: string[] = [];
  const questionBody = {
    title: 'Synthetic ownership question',
    statement: 'Leia um inteiro e imprima o dobro.',
    testCases: [{ stdin: '2', expectedOutput: '4' }],
  };

  async function open(database?: PrismaService, trustProxyHops = 0) {
    const builder = Test.createTestingModule({ imports: [AppModule] });
    if (database) builder.overrideProvider(PrismaService).useValue(database);
    const module = await builder.compile();
    const result = module.createNestApplication({ logger: false });
    configureHttp(result, { trustProxyHops });
    await result.init();
    return result;
  }
  const bootstrap = () => request(app.getHttpServer()).get('/api/auth/csrf').expect(200);
  async function login(user = student): Promise<TestSession> {
    const csrf = await bootstrap();
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Cookie', responseCookie(csrf))
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: user.email, password: testPassword })
      .expect(200);
    return {
      cookie: responseCookie(response),
      csrfToken: response.body.csrfToken,
      userId: user.id,
    };
  }
  // Password changes use their own accounts: the shared ones keep testPassword.
  async function account() {
    const user = await prisma.user.create({
      data: {
        name: 'Synthetic password owner',
        email: `${randomUUID()}@b05.example`,
        passwordHash: await app.get(PasswordService).hash(testPassword),
        role: 'STUDENT',
      },
    });
    users.push(user.id);
    return { id: user.id, email: user.email };
  }
  const newPassword = 'a brand new synthetic pass phrase';
  const signIn = async (email: string, password: string) => {
    const csrf = await bootstrap();
    return request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Cookie', responseCookie(csrf))
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email, password });
  };
  const storedHash = async (id: string) =>
    (await prisma.user.findUniqueOrThrow({ where: { id } })).passwordHash;
  beforeAll(async () => {
    app = await open();
    prisma = app.get(PrismaService);
    const hash = await app.get(PasswordService).hash(testPassword);
    const create = async (role: 'STUDENT' | 'TEACHER') => {
      const user = await prisma.user.create({
        data: {
          name: `Synthetic ${role}`,
          email: `${randomUUID()}@b05.example`,
          passwordHash: hash,
          role,
        },
      });
      users.push(user.id);
      return { id: user.id, email: user.email };
    };
    student = await create('STUDENT');
    teacher = await create('TEACHER');
    otherTeacher = await create('TEACHER');
  });
  beforeEach(async () => {
    // This suite is sequential and exclusively uses the disposable test target.
    await prisma.authRateLimit.deleteMany();
  });
  afterAll(async () => {
    if (prisma) {
      await deleteQuestionFixtures(prisma, questions);
      await prisma.user.deleteMany({ where: { id: { in: users } } });
      await prisma.authSession.deleteMany({ where: { userId: null } });
      await prisma.authRateLimit.deleteMany();
    }
    await app?.close();
  });

  it('logs in with a private cookie, persists only a hash and exposes a selected identity', async () => {
    const session = await login();
    const me = await sessionClient(app, session).get('/api/auth/me').expect(200);
    expect(me.body.user).toEqual({ ...student, name: 'Synthetic STUDENT', role: 'STUDENT' });
    expect(Object.keys(me.body).sort()).toEqual(['csrfToken', 'expiresAt', 'user']);
    expect(me.headers['cache-control']).toBe('no-store');
    const raw = session.cookie.split('=')[1];
    const row = await prisma.authSession.findUniqueOrThrow({
      where: { tokenHash: tokenHash(raw) },
    });
    expect(row.userId).toBe(student.id);
    expect(JSON.stringify(row)).not.toContain(raw);
    expect(JSON.stringify(me.body)).not.toContain(raw);
    expect(new Date(me.body.expiresAt).getTime() - row.createdAt.getTime()).toBeLessThanOrEqual(
      28800000,
    );
  });
  it('uses the same generic failure for unknown account and wrong password without creating an authenticated session', async () => {
    const csrf = await bootstrap();
    const attempt = (email: string) =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .set('Cookie', responseCookie(csrf))
        .set('X-CSRF-Token', csrf.body.csrfToken)
        .send({ email, password: 'wrong' })
        .expect(401);
    const wrong = await attempt(student.email);
    const missing = await attempt(`${randomUUID()}@b05.example`);
    expect(wrong.body).toEqual(missing.body);
    expect(wrong.body.message).toBe('E-mail ou senha inválidos.');
    const row = await prisma.authSession.findUniqueOrThrow({
      where: { tokenHash: tokenHash(responseCookie(csrf).split('=')[1]) },
    });
    expect(row.userId).toBeNull();
  });
  it('rotates the cookie and CSRF on login and rejects the old anonymous session', async () => {
    const csrf = await bootstrap();
    const oldCookie = responseCookie(csrf);
    const result = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Cookie', oldCookie)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: student.email, password: testPassword })
      .expect(200);
    const cookie = responseCookie(result);
    expect(cookie).not.toBe(oldCookie);
    expect(result.body.csrfToken).not.toBe(csrf.body.csrfToken);
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', oldCookie).expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .expect(403);
    expect(
      await prisma.authSession.findUnique({
        where: { tokenHash: tokenHash(oldCookie.split('=')[1]) },
      }),
    ).toBeNull();
  });
  it('allows only one concurrent login to consume a given session', async () => {
    const csrf = await bootstrap();
    const responses = await Promise.all(
      [1, 2].map(() =>
        request(app.getHttpServer())
          .post('/api/auth/login')
          .set('Cookie', responseCookie(csrf))
          .set('X-CSRF-Token', csrf.body.csrfToken)
          .send({ email: student.email, password: testPassword }),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 401]);
  });
  it('revokes logout server-side, clears the cookie and rejects replay', async () => {
    const session = await login();
    const result = await sessionClient(app, session).post('/api/auth/logout').expect(204);
    expect(result.headers['set-cookie'][0]).toContain('Max-Age=0');
    await sessionClient(app, session).get('/api/auth/me').expect(401);
    await sessionClient(app, session).post('/api/auth/logout').expect(401);
  });
  it('rejects expired sessions and bootstraps a new anonymous session instead of extending identity', async () => {
    const session = await login();
    await prisma.authSession.update({
      where: { tokenHash: tokenHash(session.cookie.split('=')[1]) },
      data: { expiresAt: new Date(0) },
    });
    await sessionClient(app, session).get('/api/auth/me').expect(401);
    const csrf = await sessionClient(app, session).get('/api/auth/csrf').expect(200);
    expect(csrf.body.user).toBeNull();
    expect(responseCookie(csrf)).not.toBe(session.cookie);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Cookie', session.cookie)
      .set('X-CSRF-Token', session.csrfToken)
      .send({ email: student.email, password: testPassword })
      .expect(401);
  });
  it('preserves independent browser sessions when one logs out', async () => {
    const first = await login();
    const second = await login();
    await sessionClient(app, first).post('/api/auth/logout').expect(204);
    await sessionClient(app, second).get('/api/auth/me').expect(200);
  });
  it('does not accept forged cookies, duplicate cookies, bearer tokens or identity headers', async () => {
    const session = await login();
    const path = '/api/auth/me';
    await request(app.getHttpServer())
      .get(path)
      .set('Cookie', 'codelab_session=invalid')
      .expect(401);
    await request(app.getHttpServer())
      .get(path)
      .set('Cookie', `codelab_session=${'0'.repeat(64)}`)
      .expect(401);
    await request(app.getHttpServer())
      .get(path)
      .set('Cookie', `${session.cookie}; ${session.cookie}`)
      .expect(401);
    await request(app.getHttpServer())
      .get(path)
      .set('Authorization', `Bearer ${session.cookie.split('=')[1]}`)
      .set('X-User-Id', teacher.id)
      .set('X-Role', 'TEACHER')
      .expect(401);
  });
  it('requires CSRF on logout and rejects tokens from another session', async () => {
    const session = await login();
    const other = await login();
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', session.cookie)
      .expect(403);
    await sessionClient(app, session)
      .post('/api/auth/logout')
      .set('X-CSRF-Token', other.csrfToken)
      .expect(403);
    await sessionClient(app, session).get('/api/auth/me').expect(200);
  });
  it('rejects cross-site requests, untrusted/null origins and ignores forwarded host headers', async () => {
    const session = await login();
    await request(app.getHttpServer())
      .get('/api/auth/csrf')
      .set('Sec-Fetch-Site', 'cross-site')
      .expect(403);
    for (const origin of ['https://attacker.example', 'null']) {
      await sessionClient(app, session)
        .post('/api/auth/logout')
        .set('Origin', origin)
        .set('X-Forwarded-Host', 'localhost:5173')
        .expect(403);
    }
    await sessionClient(app, session)
      .post('/api/auth/logout')
      .set('Origin', 'http://localhost:5173')
      .expect(204);
  });
  it('returns the current CSRF without extending expiration or rotating an existing session', async () => {
    const session = await login();
    const before = await sessionClient(app, session).get('/api/auth/me').expect(200);
    const after = await sessionClient(app, session).get('/api/auth/csrf').expect(200);
    expect(after.body).toEqual(before.body);
    expect(responseCookie(after)).toBe(session.cookie);
  });
  it('reads the role from the server on each request and cannot promote a student through HTTP', async () => {
    const session = await login();
    await sessionClient(app, session).get('/api/questions').set('X-Role', 'TEACHER').expect(403);
    const csrf = await bootstrap();
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Cookie', responseCookie(csrf))
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: student.email, password: testPassword, role: 'TEACHER' })
      .expect(400);
    expect((await sessionClient(app, session).get('/api/auth/me').expect(200)).body.user.role).toBe(
      'STUDENT',
    );
    const teacherAuth = await login(teacher);
    await prisma.user.update({ where: { id: teacher.id }, data: { role: 'STUDENT' } });
    try {
      await sessionClient(app, teacherAuth).get('/api/questions').expect(403);
    } finally {
      await prisma.user.update({ where: { id: teacher.id }, data: { role: 'TEACHER' } });
    }
  });
  it('scopes all question operations and paginated totals to the author, including published questions', async () => {
    const owner = await login(teacher);
    const other = await login(otherTeacher);
    const created = await sessionClient(app, owner)
      .post('/api/questions')
      .send(questionBody)
      .expect(201);
    const id = created.body.id;
    questions.push(id);
    expect((await prisma.question.findUniqueOrThrow({ where: { id } })).authorId).toBe(teacher.id);
    const path = `/api/questions/${id}`;
    await request(app.getHttpServer()).get(path).expect(401);
    await sessionClient(app, other).get(path).expect(404);
    await sessionClient(app, other).patch(path).send({ title: 'Stolen question' }).expect(404);
    await sessionClient(app, other)
      .post(path + '/publish')
      .expect(404);
    await sessionClient(app, other).delete(path).expect(404);
    const list = await sessionClient(app, other).get('/api/questions?search=Synthetic').expect(200);
    expect(list.body.total).toBe(0);
    expect(list.body.items).toEqual([]);
    await sessionClient(app, owner)
      .post(path + '/publish')
      .expect(200);
    await sessionClient(app, other).get(path).expect(404);
    const stored = await prisma.question.findUniqueOrThrow({ where: { id } });
    expect(stored.title).toBe(questionBody.title);
    expect(stored.status).toBe('PUBLISHED');
  });
  it('requires CSRF for question mutations and does not change data on rejection', async () => {
    const session = await login(teacher);
    const result = await sessionClient(app, session)
      .post('/api/questions')
      .send(questionBody)
      .expect(201);
    const id = result.body.id;
    questions.push(id);
    const path = `/api/questions/${id}`;
    await request(app.getHttpServer())
      .patch(path)
      .set('Cookie', session.cookie)
      .send({ title: 'Must not change' })
      .expect(403);
    await request(app.getHttpServer())
      .post(path + '/publish')
      .set('Cookie', session.cookie)
      .expect(403);
    await request(app.getHttpServer()).delete(path).set('Cookie', session.cookie).expect(403);
    expect((await sessionClient(app, session).get(path).expect(200)).body).toEqual(result.body);
  });
  it('preserves legacy questions without silently granting any teacher ownership', async () => {
    const legacy = await prisma.question.create({
      data: { title: 'Legacy fixture', statement: 'Unassigned legacy draft' },
    });
    questions.push(legacy.id);
    const session = await login(teacher);
    await sessionClient(app, session).get(`/api/questions/${legacy.id}`).expect(404);
    await sessionClient(app, session)
      .patch(`/api/questions/${legacy.id}`)
      .send({ title: 'Claimed' })
      .expect(404);
    expect(
      (await prisma.question.findUniqueOrThrow({ where: { id: legacy.id } })).authorId,
    ).toBeNull();
  });
  it('limits account attempts across fresh cookies and after reopening the application', async () => {
    const csrf = await bootstrap();
    const attempt = (cookie: string, token: string) =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', token)
        .send({ email: student.email, password: 'wrong' });
    for (let i = 0; i < 5; i++)
      await attempt(responseCookie(csrf), csrf.body.csrfToken).expect(401);
    await app.close();
    app = await open();
    prisma = app.get(PrismaService);
    const fresh = await bootstrap();
    await attempt(responseCookie(fresh), fresh.body.csrfToken).expect(429);
  });
  // Seeds only the disposable counter, to reach a boundary without dozens of costly password derivations.
  async function exhaust(rule: { kind: string; maximum: number }, addresses: string[]) {
    const bucket = Math.floor(Date.now() / (15 * 60 * 1000));
    const expiresAt = new Date((bucket + 1) * 15 * 60 * 1000);
    for (const ip of addresses) {
      const key = tokenHash(`${rule.kind}:${ip}:${bucket}`);
      await prisma.authRateLimit.upsert({
        where: { key },
        create: { key, attempts: rule.maximum, expiresAt },
        update: { attempts: rule.maximum },
      });
    }
  }
  // Supertest may use IPv4 or IPv4-mapped IPv6 depending on the host.
  const loopback = ['127.0.0.1', '::ffff:127.0.0.1'];
  it('limits the source IP even when emails and spoofed forwarding addresses change', async () => {
    const session = await bootstrap();
    await exhaust(AUTH_LIMITS.loginAddress, loopback);
    const result = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Cookie', responseCookie(session))
      .set('X-CSRF-Token', session.body.csrfToken)
      .set('X-Forwarded-For', '203.0.113.90')
      .send({ email: `${randomUUID()}@b05.example`, password: 'wrong' })
      .expect(429);
    expect(JSON.stringify(result.body)).not.toContain(student.email);
    expect(result.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(result.headers['retry-after']).toBe(String(result.body.retryAfterSeconds));
  });
  it('behind the configured proxy hops, limits the address the proxy appended, not one the client chose', async () => {
    const proxied = await open(undefined, 1);
    try {
      const session = await request(proxied.getHttpServer())
        .get('/api/auth/csrf')
        .set('X-Forwarded-For', '198.51.100.20')
        .expect(200);
      await exhaust(AUTH_LIMITS.loginAddress, ['203.0.113.7']);
      const attempt = (forwarded: string) =>
        request(proxied.getHttpServer())
          .post('/api/auth/login')
          .set('Cookie', responseCookie(session))
          .set('X-CSRF-Token', session.body.csrfToken)
          .set('X-Forwarded-For', forwarded)
          .send({ email: `${randomUUID()}@b05.example`, password: 'wrong' });
      // nginx appends the real peer last; anything to its left is client-supplied.
      await attempt('198.51.100.1, 203.0.113.7').expect(429);
      await attempt('203.0.113.7, 198.51.100.2').expect(401);
    } finally {
      await proxied.close();
    }
  });
  it('atomically bounds concurrent account attempts', async () => {
    const csrf = await bootstrap();
    const responses = await Promise.all(
      Array.from({ length: 7 }, () =>
        request(app.getHttpServer())
          .post('/api/auth/login')
          .set('Cookie', responseCookie(csrf))
          .set('X-CSRF-Token', csrf.body.csrfToken)
          .send({ email: `${student.email}`, password: 'wrong' }),
      ),
    );
    expect(responses.filter((r) => r.status === 401)).toHaveLength(5);
    expect(responses.filter((r) => r.status === 429)).toHaveLength(2);
  });
  it('retains sessions across application restart and enforces direct server revocation', async () => {
    const session = await login();
    await app.close();
    app = await open();
    prisma = app.get(PrismaService);
    await sessionClient(app, session).get('/api/auth/me').expect(200);
    await prisma.authSession.delete({
      where: { tokenHash: tokenHash(session.cookie.split('=')[1]) },
    });
    await sessionClient(app, session).get('/api/auth/me').expect(401);
  });
  it('uses the configured absolute expiry and production cookie flag', async () => {
    const config = app.get(ConfigService);
    const ttl = config.get('SESSION_TTL_SECONDS');
    const secure = config.get('SESSION_COOKIE_SECURE');
    config.set('SESSION_TTL_SECONDS', 60);
    config.set('SESSION_COOKIE_SECURE', true);
    try {
      const session = await login();
      const csrf = await sessionClient(app, session).get('/api/auth/csrf').expect(200);
      expect(csrf.headers['set-cookie'][0]).toContain('; Secure');
      const remaining = new Date(csrf.body.expiresAt).getTime() - Date.now();
      expect(remaining).toBeGreaterThan(55000);
      expect(remaining).toBeLessThanOrEqual(60000);
    } finally {
      config.set('SESSION_TTL_SECONDS', ttl);
      config.set('SESSION_COOKIE_SECURE', secure);
    }
  });
  it('cleans expired sessions and counters when issuing a new anonymous session', async () => {
    const staleKey = tokenHash('synthetic-expired-counter');
    const staleSession = tokenHash('synthetic-expired-session');
    await prisma.authRateLimit.create({
      data: { key: staleKey, attempts: 100, expiresAt: new Date(0) },
    });
    await prisma.authSession.create({ data: { tokenHash: staleSession, expiresAt: new Date(0) } });
    await login();
    expect(await prisma.authRateLimit.findUnique({ where: { key: staleKey } })).toBeNull();
    expect(await prisma.authSession.findUnique({ where: { tokenHash: staleSession } })).toBeNull();
  });
  it('bounds new anonymous sessions per address, never the reuse of a valid one, and ignores spoofed source headers', async () => {
    const initial = await bootstrap();
    const cookie = responseCookie(initial);
    await exhaust(AUTH_LIMITS.newSession, loopback);
    const before = await prisma.authSession.count();
    for (let index = 0; index < 3; index++) {
      await request(app.getHttpServer()).get('/api/auth/csrf').set('Cookie', cookie).expect(200);
    }
    const limited = await request(app.getHttpServer())
      .get('/api/auth/csrf')
      .set('X-Forwarded-For', '203.0.113.30')
      .expect(429);
    expect(limited.headers['set-cookie']).toBeUndefined();
    expect(await prisma.authSession.count()).toBe(before);
  });
  it('rolls back session rotation if storing the authenticated session fails', async () => {
    const csrf = await bootstrap();
    const cookie = responseCookie(csrf);
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b05_reject_session() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."userId" IS NOT NULL THEN RAISE EXCEPTION 'synthetic session failure'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b05_reject BEFORE INSERT ON "AuthSession" FOR EACH ROW EXECUTE FUNCTION b05_reject_session()`,
    );
    try {
      const result = await request(app.getHttpServer())
        .post('/api/auth/login')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', csrf.body.csrfToken)
        .send({ email: student.email, password: testPassword })
        .expect(503);
      expect(result.headers['set-cookie']).toBeUndefined();
      expect(result.body.message).toBe('Não foi possível acessar a autenticação.');
      expect(JSON.stringify(result.body)).not.toContain('synthetic session failure');
      const row = await prisma.authSession.findUniqueOrThrow({
        where: { tokenHash: tokenHash(cookie.split('=')[1]) },
      });
      expect(row.userId).toBeNull();
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER b05_reject ON "AuthSession"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION b05_reject_session()`);
    }
  });
  it('changes the password with the current one, rotates this session and ends every other one', async () => {
    const user = await account();
    const first = await login(user);
    const second = await login(user);
    const before = await storedHash(user.id);
    const result = await sessionClient(app, first)
      .post('/api/auth/password')
      .send({ currentPassword: testPassword, newPassword })
      .expect(200);
    assertResponse('changePassword', 200, result.body);
    expect(result.body.user).toEqual({
      id: user.id,
      email: user.email,
      name: 'Synthetic password owner',
      role: 'STUDENT',
    });
    expect(result.headers['cache-control']).toBe('no-store');
    const rotated: TestSession = {
      cookie: responseCookie(result),
      csrfToken: result.body.csrfToken,
      userId: user.id,
    };
    expect(rotated.cookie).not.toBe(first.cookie);
    expect(rotated.csrfToken).not.toBe(first.csrfToken);
    await sessionClient(app, first).get('/api/auth/me').expect(401);
    await sessionClient(app, second).get('/api/auth/me').expect(401);
    await sessionClient(app, rotated).get('/api/auth/me').expect(200);
    expect(await prisma.authSession.count({ where: { userId: user.id } })).toBe(1);
    const after = await storedHash(user.id);
    expect(after).not.toBe(before);
    expect(after).not.toContain(newPassword);
    expect(await app.get(PasswordService).verify(newPassword, after)).toBe(true);
    expect((await signIn(user.email, testPassword)).status).toBe(401);
    expect((await signIn(user.email, newPassword)).status).toBe(200);
  });
  it('refuses a wrong or unchanged current password with 403/400 and leaves account and sessions alone', async () => {
    const user = await account();
    const session = await login(user);
    const other = await login(user);
    const before = await storedHash(user.id);
    const wrong = await sessionClient(app, session)
      .post('/api/auth/password')
      .send({ currentPassword: 'not the synthetic password', newPassword })
      .expect(403);
    expect(wrong.body).toEqual({
      statusCode: 403,
      message: 'Senha atual incorreta.',
      error: 'CURRENT_PASSWORD_MISMATCH',
    });
    assertResponse('changePassword', 403, wrong.body);
    expect(wrong.headers['set-cookie']).toBeUndefined();
    const same = await sessionClient(app, session)
      .post('/api/auth/password')
      .send({ currentPassword: testPassword, newPassword: testPassword })
      .expect(400);
    expect(same.body.message).toBe('A nova senha deve ser diferente da atual.');
    await sessionClient(app, session)
      .post('/api/auth/password')
      .send({ currentPassword: testPassword, newPassword: 'short' })
      .expect(400);
    expect(await storedHash(user.id)).toBe(before);
    await sessionClient(app, session).get('/api/auth/me').expect(200);
    await sessionClient(app, other).get('/api/auth/me').expect(200);
  });
  it('limits checks per account across its sessions, even with the right password, and needs a signed-in session with CSRF', async () => {
    const user = await account();
    const [first, second] = [await login(user), await login(user)];
    const before = await storedHash(user.id);
    for (const session of [first, second, first, second, first])
      await sessionClient(app, session)
        .post('/api/auth/password')
        .send({ currentPassword: 'not the synthetic password', newPassword })
        .expect(403);
    const limited = await sessionClient(app, second)
      .post('/api/auth/password')
      .send({ currentPassword: testPassword, newPassword })
      .expect(429);
    expect(limited.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(limited.headers['retry-after']).toBe(String(limited.body.retryAfterSeconds));
    expect(await storedHash(user.id)).toBe(before);
    const csrf = await bootstrap();
    await request(app.getHttpServer())
      .post('/api/auth/password')
      .set('Cookie', responseCookie(csrf))
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ currentPassword: testPassword, newPassword })
      .expect(401);
    const csrfRefusal = await request(app.getHttpServer())
      .post('/api/auth/password')
      .set('Cookie', first.cookie)
      .send({ currentPassword: testPassword, newPassword })
      .expect(403);
    expect(csrfRefusal.body.error).not.toBe('CURRENT_PASSWORD_MISMATCH');
  });
  it('lets only one of two concurrent changes win, without deadlock or a second surviving session', async () => {
    const user = await account();
    const sessions = [await login(user), await login(user)];
    const responses = await Promise.all(
      sessions.map((session, index) =>
        sessionClient(app, session)
          .post('/api/auth/password')
          .send({ currentPassword: testPassword, newPassword: `${newPassword} ${index}` }),
      ),
    );
    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => [401, 409].includes(status))).toHaveLength(1);
    const winner = statuses.indexOf(200);
    expect(await prisma.authSession.count({ where: { userId: user.id } })).toBe(1);
    expect(
      await app.get(PasswordService).verify(`${newPassword} ${winner}`, await storedHash(user.id)),
    ).toBe(true);
  });
  it('rolls back the new password if the new session cannot be stored', async () => {
    const user = await account();
    const session = await login(user);
    const before = await storedHash(user.id);
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b05_reject_password_session() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."userId" IS NOT NULL THEN RAISE EXCEPTION 'synthetic session failure'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b05_reject_password BEFORE INSERT ON "AuthSession" FOR EACH ROW EXECUTE FUNCTION b05_reject_password_session()`,
    );
    try {
      const result = await sessionClient(app, session)
        .post('/api/auth/password')
        .send({ currentPassword: testPassword, newPassword })
        .expect(503);
      expect(result.headers['set-cookie']).toBeUndefined();
      expect(JSON.stringify(result.body)).not.toContain('synthetic session failure');
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER b05_reject_password ON "AuthSession"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION b05_reject_password_session()`);
    }
    expect(await storedHash(user.id)).toBe(before);
    await sessionClient(app, session).get('/api/auth/me').expect(200);
  });
  it('sanitizes database failures on both bootstrap and protected routes', async () => {
    const session = await login();
    const url = new URL(testUrl);
    url.port = '1';
    const failedApp = await open(
      new PrismaService(new ConfigService({ DATABASE_URL: url.toString() })),
    );
    try {
      const result = await request(failedApp.getHttpServer()).get('/api/auth/csrf').expect(503);
      expect(result.body.message).toBe('Não foi possível acessar a autenticação.');
      expect(JSON.stringify(result.body)).not.toContain('postgresql:');
      await sessionClient(failedApp, session).get('/api/auth/me').expect(503);
      await request(failedApp.getHttpServer()).get('/api/health').expect(200);
    } finally {
      await failedApp.close();
    }
  });
});
