import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { CreateUserDto } from '../src/modules/users/create-user.dto.js';
import { UsersService } from '../src/modules/users/users.service.js';
import { configureHttp } from '../src/setup-http.js';

describe('Registration transport (service simulated, no database)', () => {
  let app: INestApplication;
  let received: CreateUserDto[];
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ isReady: async () => true })
      .overrideProvider(UsersService)
      .useValue({
        registerStudent: async (input: CreateUserDto) => {
          received.push(input);
          return { id: 'synthetic-id', name: input.name, email: input.email, role: 'STUDENT' };
        },
      })
      .compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
  });
  beforeEach(() => {
    received = [];
  });
  afterAll(async () => {
    await app?.close();
  });
  const input = {
    name: '  Ana Silva  ',
    email: '  ANA@EXAMPLE.COM  ',
    password: '  synthetic-password-123  ',
  };

  it('normalizes name/email, preserves the password and delegates', async () => {
    await request(app.getHttpServer())
      .post('/api/users')
      .send(input)
      .expect(201)
      .expect({ id: 'synthetic-id', name: 'Ana Silva', email: 'ana@example.com', role: 'STUDENT' });
    expect(received).toHaveLength(1);
    expect(received[0]).toEqual({
      name: 'Ana Silva',
      email: 'ana@example.com',
      password: input.password,
    });
  });
  it.each(['role', 'passwordHash', 'id', 'createdAt'])(
    'rejects extra privileged field %s before the service',
    async (field) => {
      await request(app.getHttpServer())
        .post('/api/users')
        .send({ ...input, [field]: 'TEACHER' })
        .expect(400);
      expect(received).toHaveLength(0);
    },
  );
  it.each([
    { name: ' ' },
    { name: 123 },
    { name: 'A'.repeat(121) },
    { name: 'Ana\nSilva' },
    { email: 'invalid' },
    { password: 'short' },
    { password: ' '.repeat(12) },
    { password: 'x'.repeat(129) },
    { password: 123 },
    { password: null },
  ])('rejects invalid input before calling the service', async (patch) => {
    const result = await request(app.getHttpServer())
      .post('/api/users')
      .send({ ...input, ...patch })
      .expect(400);
    expect(JSON.stringify(result.body)).not.toContain(input.password);
    expect(received).toHaveLength(0);
  });
  it('exposes no public listing or teacher-creation route', async () => {
    await request(app.getHttpServer()).get('/api/users').expect(404);
    await request(app.getHttpServer()).post('/api/users/teachers').send(input).expect(404);
  });
});
