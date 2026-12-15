import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { PasswordService } from '../../src/modules/users/password.service.js';
import { REGISTRATION_LIMIT } from '../../src/modules/users/users.service.js';
import { tokenHash } from '../../src/modules/auth/auth-http.js';
import { configureHttp } from '../../src/setup-http.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
const testUrl = validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);
const password = 'synthetic-password-123';
const uniqueEmail = () => `${randomUUID()}@b04.example`;

function runTeacherCli(
  input: string,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['dist/cli/create-teacher.js'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timeout = setTimeout(() => child.kill('SIGKILL'), 10000);
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timeout);
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(input);
  });
}

describe('Users with disposable PostgreSQL (real HTTP/Prisma/CLI)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const passwords = new PasswordService();
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    if (prisma) await prisma.user.deleteMany({ where: { email: { endsWith: '@b04.example' } } });
    await app?.close();
  });

  it('persists a student with a real password hash and returns only public fields', async () => {
    const email = uniqueEmail();
    const response = await request(app.getHttpServer())
      .post('/api/users')
      .send({ name: '  Ana Silva  ', email: `  ${email.toUpperCase()}  `, password })
      .expect(201);
    expect(Object.keys(response.body).sort()).toEqual(['createdAt', 'email', 'id', 'name', 'role']);
    expect(response.body).toMatchObject({ name: 'Ana Silva', email, role: 'STUDENT' });
    expect(JSON.stringify(response.body)).not.toContain(password);
    const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(stored.passwordHash).not.toBe(password);
    expect(await passwords.verify(password, stored.passwordHash)).toBe(true);
    expect(JSON.stringify(response.body)).not.toContain(stored.passwordHash);
  });
  it('handles concurrent duplicate email with one creation and one conflict', async () => {
    const email = uniqueEmail();
    const responses = await Promise.all([
      request(app.getHttpServer()).post('/api/users').send({ name: 'Aluno A', email, password }),
      request(app.getHttpServer())
        .post('/api/users')
        .send({ name: 'Aluno B', email: email.toUpperCase(), password }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    for (const response of responses) expect(JSON.stringify(response.body)).not.toContain(password);
  });
  it('rejects a student trying to assign a teacher role or password hash', async () => {
    const email = uniqueEmail();
    await request(app.getHttpServer())
      .post('/api/users')
      .send({ name: 'Aluno', email, password, role: 'TEACHER', passwordHash: 'injected' })
      .expect(400);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });
  it('enforces normalized email in the database as well', async () => {
    await expect(
      prisma.user.create({
        data: {
          name: 'Invalid normalization',
          email: uniqueEmail().toUpperCase(),
          passwordHash: 'synthetic-fixture',
        },
      }),
    ).rejects.toThrow();
  });
  it('creates a teacher only through the administrative CLI, without printing credentials', async () => {
    const email = uniqueEmail();
    const result = await runTeacherCli(
      JSON.stringify({ name: 'Professora Lívia', email, password }),
    );
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toMatchObject({
      name: 'Professora Lívia',
      email,
      role: 'TEACHER',
    });
    const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(stored.role).toBe('TEACHER');
    expect(await passwords.verify(password, stored.passwordHash)).toBe(true);
    expect(result.stdout).not.toContain(password);
    expect(result.stdout).not.toContain(stored.passwordHash);
  });
  it('does not promote or overwrite an existing student when the CLI email conflicts', async () => {
    const email = uniqueEmail();
    await request(app.getHttpServer())
      .post('/api/users')
      .send({ name: 'Aluno Original', email, password })
      .expect(201);
    const before = await prisma.user.findUniqueOrThrow({ where: { email } });
    const result = await runTeacherCli(
      JSON.stringify({ name: 'Professor', email: email.toUpperCase(), password }),
    );
    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Nenhuma conta foi alterada');
    expect(result.stderr).not.toContain(password);
    const after = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(after).toEqual(before);
  });
  it('validates CLI input and extra fields without printing supplied values', async () => {
    const email = uniqueEmail();
    const result = await runTeacherCli(
      JSON.stringify({ name: 'Professor', email, password, role: 'TEACHER' }),
    );
    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).not.toContain(password);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });
  it('sanitizes registration failures when PostgreSQL is unavailable', async () => {
    const unreachable = new URL(testUrl);
    unreachable.port = '1';
    const database = new PrismaService(new ConfigService({ DATABASE_URL: unreachable.toString() }));
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(database)
      .compile();
    const failedApp = module.createNestApplication({ logger: false });
    configureHttp(failedApp);
    await failedApp.init();
    try {
      const response = await request(failedApp.getHttpServer())
        .post('/api/users')
        .send({ name: 'Aluno', email: uniqueEmail(), password })
        .expect(503);
      expect(response.body.message).toBe('Não foi possível cadastrar o usuário.');
      expect(JSON.stringify(response.body)).not.toContain(password);
      expect(JSON.stringify(response.body)).not.toContain('postgresql:');
    } finally {
      await failedApp.close();
    }
  });
  it('limits registrations per client address before deriving any password, ignoring spoofed forwarding headers', async () => {
    const bucket = Math.floor(Date.now() / REGISTRATION_LIMIT.windowMs);
    const expiresAt = new Date((bucket + 1) * REGISTRATION_LIMIT.windowMs);
    // Supertest may use IPv4 or IPv4-mapped IPv6 depending on the host.
    for (const ip of ['127.0.0.1', '::ffff:127.0.0.1']) {
      const key = tokenHash(`${REGISTRATION_LIMIT.kind}:${ip}:${bucket}`);
      await prisma.authRateLimit.upsert({
        where: { key },
        create: { key, attempts: REGISTRATION_LIMIT.maximum, expiresAt },
        update: { attempts: REGISTRATION_LIMIT.maximum },
      });
    }
    try {
      const email = uniqueEmail();
      const response = await request(app.getHttpServer())
        .post('/api/users')
        .set('X-Forwarded-For', '203.0.113.44')
        .send({ name: 'Aluno', email, password })
        .expect(429);
      expect(response.body.retryAfterSeconds).toBeGreaterThan(0);
      expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
    } finally {
      await prisma.authRateLimit.deleteMany();
    }
  });
});
