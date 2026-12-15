import 'reflect-metadata';
import { jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { csrfToken, type SessionContext } from '../src/modules/auth/auth-http.js';
import { configureHttp } from '../src/setup-http.js';

describe('Authentication HTTP and guards (sessions simulated)', () => {
  let app: INestApplication;
  const token = 'a'.repeat(64);
  const session: SessionContext = {
    token,
    tokenHash: 'b'.repeat(64),
    expiresAt: new Date('2030-01-01'),
    user: null,
  };
  let authenticated = false;
  const login = jest.fn(async (_input: unknown) => ({
    ...session,
    user: { id: 'teacher', name: 'Teacher', email: 'teacher@example.test', role: 'TEACHER' },
  }));
  const rotated = 'c'.repeat(64);
  const changePassword = jest.fn(async (_input: unknown) => ({
    ...session,
    token: rotated,
    user: { id: 'student', name: 'Student', email: 'student@example.test', role: 'STUDENT' },
  }));
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(AuthService)
      .useValue({
        secureCookie: true,
        resolve: async (req: { headers: Record<string, string> }) =>
          req.headers.cookie === `codelab_session=${token}`
            ? {
                ...session,
                user: authenticated
                  ? {
                      id: 'student',
                      name: 'Student',
                      email: 'student@example.test',
                      role: 'STUDENT',
                    }
                  : null,
              }
            : null,
        bootstrap: async () => session,
        login,
        changePassword,
        checkRequestOrigin: () => {},
        response: (value: SessionContext) => ({
          user: value.user,
          csrfToken: csrfToken(value.token),
          expiresAt: value.expiresAt,
        }),
      })
      .compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
  });
  beforeEach(() => {
    authenticated = false;
    login.mockClear();
    changePassword.mockClear();
  });
  afterAll(async () => {
    await app.close();
  });
  const post = () =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Cookie', `codelab_session=${token}`)
      .set('X-CSRF-Token', csrfToken(token));

  it('issues a private host cookie and prevents caching, including errors', async () => {
    const response = await request(app.getHttpServer()).get('/api/auth/csrf').expect(200);
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly; SameSite=Lax');
    expect(response.headers['set-cookie'][0]).toContain('; Secure');
    expect(response.headers['set-cookie'][0]).not.toContain('Domain=');
    expect(response.headers['cache-control']).toBe('no-store');
    const failed = await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    expect(failed.headers['cache-control']).toBe('no-store');
  });
  it('normalizes email but preserves the submitted password', async () => {
    await post().send({ email: '  TEACHER@example.test ', password: ' keep spaces ' }).expect(200);
    expect(login.mock.calls[0]?.[0]).toEqual({
      email: 'teacher@example.test',
      password: ' keep spaces ',
    });
  });
  it.each([
    { email: 'bad', password: 'x' },
    { email: 'a@example.test', password: '' },
    { email: 'a@example.test', password: 'a'.repeat(129) },
    { email: 'a@example.test', password: 12 },
    { email: 'a@example.test', password: 'x', role: 'TEACHER' },
    { email: 'a@example.test', password: 'x', userId: 'injected' },
  ])('rejects invalid credentials/identity fields', async (body) => {
    await post().send(body).expect(400);
    expect(login).not.toHaveBeenCalled();
  });
  it('requires a session and an explicit matching CSRF header for login', async () => {
    await request(app.getHttpServer()).post('/api/auth/login').send({}).expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Cookie', `codelab_session=${token}`)
      .send({})
      .expect(403);
    await post().set('X-CSRF-Token', '0'.repeat(64)).send({}).expect(403);
    expect(login).not.toHaveBeenCalled();
  });
  it('rejects an anonymous session and student access to authoring routes', async () => {
    await request(app.getHttpServer())
      .get('/api/questions')
      .set('Cookie', `codelab_session=${token}`)
      .expect(401);
    authenticated = true;
    await request(app.getHttpServer())
      .get('/api/questions')
      .set('Cookie', `codelab_session=${token}`)
      .expect(403);
  });
  describe('password change', () => {
    const change = () =>
      request(app.getHttpServer())
        .post('/api/auth/password')
        .set('Cookie', `codelab_session=${token}`)
        .set('X-CSRF-Token', csrfToken(token));
    it('requires a signed-in session and its CSRF header', async () => {
      const body = { currentPassword: 'x', newPassword: 'a long new password' };
      await change().send(body).expect(401);
      authenticated = true;
      await request(app.getHttpServer()).post('/api/auth/password').send(body).expect(401);
      await change().set('X-CSRF-Token', '0'.repeat(64)).send(body).expect(403);
      expect(changePassword).not.toHaveBeenCalled();
    });
    it('passes both passwords unchanged and rotates the cookie and CSRF', async () => {
      authenticated = true;
      const body = { currentPassword: ' old with spaces ', newPassword: ' new pass phrase ' };
      const response = await change().send(body).expect(200);
      expect(changePassword.mock.calls[0]?.[0]).toEqual(body);
      expect(response.headers['set-cookie'][0]).toContain(`codelab_session=${rotated}`);
      expect(response.body.csrfToken).toBe(csrfToken(rotated));
      expect(response.headers['cache-control']).toBe('no-store');
    });
    it.each([
      {},
      { currentPassword: 'x' },
      { currentPassword: '', newPassword: 'a long new password' },
      { currentPassword: 'x', newPassword: 'short' },
      { currentPassword: 'x', newPassword: 'a'.repeat(129) },
      { currentPassword: 'a'.repeat(129), newPassword: 'a long new password' },
      { currentPassword: 'x', newPassword: ' '.repeat(12) },
      { currentPassword: 'x', newPassword: 123456789012 },
      { currentPassword: 'x', newPassword: 'a long new password', userId: 'teacher' },
    ])('rejects invalid bodies before any check', async (body) => {
      authenticated = true;
      await change().send(body).expect(400);
      expect(changePassword).not.toHaveBeenCalled();
    });
  });
});
