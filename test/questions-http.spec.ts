import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SessionGuard } from '../src/modules/auth/session.guard.js';
import type { AuthRequest } from '../src/modules/auth/auth-http.js';
import type { ExecutionContext } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { QuestionsService } from '../src/modules/questions/questions.service.js';
import { configureHttp } from '../src/setup-http.js';

describe('Question transport (service simulated, no database/executor)', () => {
  let app: INestApplication;
  let received: unknown[];
  const id = '30000000-0000-4000-8000-000000000001';
  const valid = {
    title: '  Soma de números  ',
    statement: 'Leia dois inteiros e imprima sua soma.',
    testCases: [{ stdin: '2 3\n', expectedOutput: '5\n' }],
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(SessionGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          context.switchToHttp().getRequest<AuthRequest>().auth = {
            token: 'a'.repeat(64),
            tokenHash: 'b'.repeat(64),
            expiresAt: new Date(),
            user: {
              id: '40000000-0000-4000-8000-000000000001',
              name: 'Synthetic teacher',
              email: 'teacher@example.test',
              role: 'TEACHER',
            },
          };
          return true;
        },
      })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(QuestionsService)
      .useValue({
        create: async (input: unknown) => {
          received.push(input);
          return { id, status: 'DRAFT' };
        },
        update: async (_id: string, input: unknown) => {
          received.push(input);
          return { id };
        },
        publish: async () => {
          received.push('publish');
          return { id, status: 'PUBLISHED' };
        },
        list: async (query: unknown) => {
          received.push(query);
          return { items: [], total: 0 };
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
    await app.close();
  });

  it('validates nested cases, trims only the title and preserves text/whitespace', async () => {
    await request(app.getHttpServer()).post('/api/questions').send(valid).expect(201);
    expect(received[0]).toEqual({ ...valid, title: 'Soma de números' });
  });
  it('accepts an incomplete draft and accepts empty expected output', async () => {
    await request(app.getHttpServer())
      .post('/api/questions')
      .send({ title: 'Rascunho', statement: valid.statement })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/questions')
      .send({ ...valid, testCases: [{ stdin: '', expectedOutput: '' }] })
      .expect(201);
  });
  it.each([
    {},
    { title: ' ' },
    { statement: 'curto' },
    { title: 'x'.repeat(161) },
    { statement: ' '.repeat(20) },
    { language: 'ruby' },
    { starterCode: null },
    { testCases: null },
    { testCases: {} },
    { testCases: [null] },
    { testCases: [{ stdin: 1, expectedOutput: '5' }] },
    { testCases: [{ stdin: '' }] },
    { testCases: [{ stdin: '', expectedOutput: null }] },
    { testCases: [{ stdin: 'x'.repeat(10001), expectedOutput: '' }] },
    { testCases: Array.from({ length: 21 }, (_, n) => ({ stdin: String(n), expectedOutput: '' })) },
  ])('rejects invalid creation fields before the service', async (patch) => {
    const body = Object.keys(patch).length ? { ...valid, ...patch } : {};
    await request(app.getHttpServer()).post('/api/questions').send(body).expect(400);
    expect(received).toHaveLength(0);
  });
  it.each(['authorId', 'status', 'publishedAt', 'cpu_time_limit', 'id'])(
    'rejects internal field %s',
    async (field) => {
      await request(app.getHttpServer())
        .post('/api/questions')
        .send({ ...valid, [field]: 'injected' })
        .expect(400);
      expect(received).toHaveLength(0);
    },
  );
  it('accepts the largest valid question, above the 100 KB Express default', async () => {
    const largest = {
      title: 'T'.repeat(160),
      statement: 'S'.repeat(20000),
      learningObjective: 'L'.repeat(2000),
      inputDescription: 'I'.repeat(5000),
      outputDescription: 'O'.repeat(5000),
      constraints: 'C'.repeat(5000),
      starterCode: 'P'.repeat(20000),
      testCases: Array.from({ length: 20 }, (_, n) => ({
        stdin: String(n).padEnd(10000, 'i'),
        expectedOutput: 'e'.repeat(10000),
        explanation: 'x'.repeat(2000),
        visibility: 'HIDDEN',
      })),
    };
    expect(Buffer.byteLength(JSON.stringify(largest))).toBeGreaterThan(400 * 1024);
    await request(app.getHttpServer()).post('/api/questions').send(largest).expect(201);
    expect(received).toHaveLength(1);
  });
  it('rejects bodies above the 1 MB limit with 413, before validation and the service', async () => {
    await request(app.getHttpServer())
      .post('/api/questions')
      .send({ ...valid, statement: 'S'.repeat(1024 * 1024) })
      .expect(413);
    expect(received).toHaveLength(0);
  });
  it('accepts hidden cases in teacher authoring after B08', async () => {
    await request(app.getHttpServer())
      .post('/api/questions')
      .send({
        ...valid,
        testCases: [{ stdin: 'secret', expectedOutput: 'secret', visibility: 'HIDDEN' }],
      })
      .expect(201);
    expect(received[0]).toMatchObject({
      testCases: [{ stdin: 'secret', expectedOutput: 'secret', visibility: 'HIDDEN' }],
    });
  });
  it('validates PATCH fields independently and supports replacing cases with an empty draft', async () => {
    await request(app.getHttpServer())
      .patch(`/api/questions/${id}`)
      .send({ title: 'Novo título' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/api/questions/${id}`)
      .send({ testCases: [] })
      .expect(200);
    expect(received).toEqual([{ title: 'Novo título' }, { testCases: [] }]);
  });
  it('rejects nullable title or invalid cases on PATCH', async () => {
    await request(app.getHttpServer())
      .patch(`/api/questions/${id}`)
      .send({ title: null })
      .expect(400);
    await request(app.getHttpServer())
      .patch(`/api/questions/${id}`)
      .send({ testCases: [{ stdin: '', expectedOutput: 5 }] })
      .expect(400);
    expect(received).toHaveLength(0);
  });
  it('parses bounded pagination/status/search and rejects extra query fields', async () => {
    await request(app.getHttpServer())
      .get('/api/questions?page=2&pageSize=5&status=PUBLISHED&search=%20Soma%20')
      .expect(200);
    expect(received[0]).toEqual({ page: 2, pageSize: 5, status: 'PUBLISHED', search: 'Soma' });
    await request(app.getHttpServer()).get('/api/questions?pageSize=51').expect(400);
    await request(app.getHttpServer()).get('/api/questions?page=0').expect(400);
    await request(app.getHttpServer()).get('/api/questions?status=UNKNOWN').expect(400);
    await request(app.getHttpServer()).get('/api/questions?authorId=injected').expect(400);
  });
  it('accepts publication without body but rejects client-controlled publication fields', async () => {
    await request(app.getHttpServer()).post(`/api/questions/${id}/publish`).expect(200);
    await request(app.getHttpServer())
      .post(`/api/questions/${id}/publish`)
      .send({ authorId: 'injected' })
      .expect(400);
    expect(received).toEqual(['publish']);
  });
  it('validates UUIDs before database access', async () => {
    await request(app.getHttpServer()).get('/api/questions/invalid').expect(400);
    await request(app.getHttpServer())
      .patch('/api/questions/invalid')
      .send({ title: 'Novo' })
      .expect(400);
    await request(app.getHttpServer()).delete('/api/questions/invalid').expect(400);
  });
});
