import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { UsersService } from '../../src/modules/users/users.service.js';

export interface TestSession {
  cookie: string;
  csrfToken: string;
  userId: string;
}
export const testPassword = 'synthetic-session-password-123';

export function responseCookie(response: { headers: Record<string, unknown> }): string {
  const cookies = response.headers['set-cookie'];
  if (!Array.isArray(cookies) || typeof cookies[0] !== 'string')
    throw new Error('Expected session cookie');
  return cookies[0].split(';')[0];
}

export async function teacherSession(app: INestApplication): Promise<TestSession> {
  const user = await app.get(UsersService).createTeacher({
    name: 'Synthetic teacher',
    email: `${randomUUID()}@b05.example`,
    password: testPassword,
  });
  const bootstrap = await request(app.getHttpServer()).get('/api/auth/csrf').expect(200);
  const login = await request(app.getHttpServer())
    .post('/api/auth/login')
    .set('Cookie', responseCookie(bootstrap))
    .set('X-CSRF-Token', bootstrap.body.csrfToken)
    .send({ email: user.email, password: testPassword })
    .expect(200);
  return { userId: user.id, cookie: responseCookie(login), csrfToken: login.body.csrfToken };
}

export function sessionClient(app: INestApplication, session: TestSession) {
  const client = request(app.getHttpServer());
  const headers = { Cookie: session.cookie, 'X-CSRF-Token': session.csrfToken };
  return {
    get: (path: string) => client.get(path).set(headers),
    post: (path: string) => client.post(path).set(headers),
    patch: (path: string) => client.patch(path).set(headers),
    delete: (path: string) => client.delete(path).set(headers),
  };
}
