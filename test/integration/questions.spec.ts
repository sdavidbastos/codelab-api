import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { configureHttp } from '../../src/setup-http.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
const testUrl = validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('Questions with disposable PostgreSQL (real HTTP/Prisma)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const ids: string[] = [];
  const body = () => ({
    title: `Soma ${randomUUID()}`,
    statement: 'Leia dois inteiros na mesma linha e imprima sua soma.',
    learningObjective: 'Praticar leitura e operações aritméticas.',
    inputDescription: 'Dois inteiros separados por espaço.',
    outputDescription: 'Um inteiro com a soma.',
    constraints: 'Inteiros entre -100 e 100.',
    starterCode: 'a, b = map(int, input().split())\n',
    language: 'python3',
    testCases: [
      { stdin: '2 3\n', expectedOutput: '5\n', explanation: '2 + 3 = 5.' },
      { stdin: '-4 7\n', expectedOutput: '3\n' },
    ],
  });
  async function create(patch: Record<string, unknown> = {}) {
    const response = await request(app.getHttpServer())
      .post('/api/questions')
      .send({ ...body(), ...patch })
      .expect(201);
    ids.push(response.body.id);
    return response.body;
  }
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    if (prisma) await prisma.question.deleteMany({ where: { id: { in: ids } } });
    await app?.close();
  });

  it('creates a draft and ordered public cases with all authoring fields', async () => {
    const question = await create();
    expect(question).toMatchObject({ status: 'DRAFT', language: 'python3', publishedAt: null });
    expect(question.testCases).toHaveLength(2);
    expect(question.testCases.map((c: { position: number }) => c.position)).toEqual([1, 2]);
    expect(question.testCases[0]).toMatchObject({
      stdin: '2 3\n',
      expectedOutput: '5\n',
      explanation: '2 + 3 = 5.',
    });
    expect(question.testCases[0]).not.toHaveProperty('questionId');
    expect(await prisma.questionTestCase.count({ where: { questionId: question.id } })).toBe(2);
    const fetched = await request(app.getHttpServer())
      .get(`/api/questions/${question.id}`)
      .expect(200);
    expect(fetched.body).toEqual(question);
  });
  it('preserves empty output, Unicode, leading and trailing spaces', async () => {
    const question = await create({
      testCases: [{ stdin: ' ação 👩🏽‍💻 \n', expectedOutput: '', explanation: 'Saída vazia.' }],
    });
    expect(question.testCases[0]).toMatchObject({ stdin: ' ação 👩🏽‍💻 \n', expectedOutput: '' });
  });
  it('saves a draft without cases but refuses publication until a case is supplied', async () => {
    const question = await create({ testCases: [] });
    await request(app.getHttpServer()).post(`/api/questions/${question.id}/publish`).expect(409);
    const stored = await prisma.question.findUniqueOrThrow({ where: { id: question.id } });
    expect(stored.status).toBe('DRAFT');
    expect(stored.updatedAt.toISOString()).toBe(question.updatedAt);
  });
  it('replaces the draft cases atomically and keeps other content', async () => {
    const question = await create();
    const updated = await request(app.getHttpServer())
      .patch(`/api/questions/${question.id}`)
      .send({ title: 'Título revisado', testCases: [{ stdin: '0 0\n', expectedOutput: '0\n' }] })
      .expect(200);
    expect(updated.body.title).toBe('Título revisado');
    expect(updated.body.statement).toBe(question.statement);
    expect(updated.body.testCases).toHaveLength(1);
    expect(await prisma.questionTestCase.count({ where: { questionId: question.id } })).toBe(1);
  });
  it('rejects duplicate input without changing the existing draft', async () => {
    const question = await create();
    await request(app.getHttpServer())
      .patch(`/api/questions/${question.id}`)
      .send({
        title: 'Must not persist',
        testCases: [
          { stdin: '', expectedOutput: '' },
          { stdin: '', expectedOutput: 'different' },
        ],
      })
      .expect(400);
    expect(
      (await request(app.getHttpServer()).get(`/api/questions/${question.id}`).expect(200)).body,
    ).toEqual(question);
  });
  it('rolls back both question and case replacement if a later database write fails', async () => {
    const question = await create();
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION q01_test_reject_case() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."expectedOutput" = 'synthetic reject' THEN RAISE EXCEPTION 'synthetic write failure'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER q01_test_reject BEFORE INSERT ON "QuestionTestCase" FOR EACH ROW EXECUTE FUNCTION q01_test_reject_case()`,
    );
    try {
      const response = await request(app.getHttpServer())
        .patch(`/api/questions/${question.id}`)
        .send({
          title: 'Must roll back',
          testCases: [{ stdin: 'fixture', expectedOutput: 'synthetic reject' }],
        })
        .expect(503);
      expect(response.body.message).toBe('Não foi possível acessar o cadastro de questões.');
      expect(
        (await request(app.getHttpServer()).get(`/api/questions/${question.id}`).expect(200)).body,
      ).toEqual(question);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER q01_test_reject ON "QuestionTestCase"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION q01_test_reject_case()`);
    }
  });
  it('publishes once, preserves content and refuses later edits/deletion', async () => {
    const question = await create();
    const path = `/api/questions/${question.id}`;
    const published = (
      await request(app.getHttpServer())
        .post(path + '/publish')
        .expect(200)
    ).body;
    expect(published.status).toBe('PUBLISHED');
    expect(published.publishedAt).not.toBeNull();
    expect(
      (
        await request(app.getHttpServer())
          .post(path + '/publish')
          .expect(200)
      ).body,
    ).toEqual(published);
    await request(app.getHttpServer())
      .patch(path)
      .send({ testCases: [], title: 'Must not change' })
      .expect(409);
    await request(app.getHttpServer()).delete(path).expect(409);
    expect((await request(app.getHttpServer()).get(path).expect(200)).body).toEqual(published);
  });
  it('serializes case clearing against concurrent publication and never publishes an empty battery', async () => {
    const question = await create();
    const path = `/api/questions/${question.id}`;
    const responses = await Promise.all([
      request(app.getHttpServer()).patch(path).send({ testCases: [] }),
      request(app.getHttpServer()).post(path + '/publish'),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const stored = await prisma.question.findUniqueOrThrow({
      where: { id: question.id },
      include: { testCases: true },
    });
    if (stored.status === 'PUBLISHED') expect(stored.testCases.length).toBeGreaterThan(0);
    else expect(stored.testCases).toHaveLength(0);
  });
  it('returns bounded summaries with filters, without test data in list rows', async () => {
    const marker = randomUUID();
    const question = await create({ title: `Busca ${marker}` });
    const result = await request(app.getHttpServer())
      .get(`/api/questions?search=${marker}&status=DRAFT&page=1&pageSize=1`)
      .expect(200);
    expect(result.body).toMatchObject({ total: 1, page: 1, pageSize: 1 });
    expect(result.body.items[0]).toMatchObject({ id: question.id, testCaseCount: 2 });
    expect(result.body.items[0]).not.toHaveProperty('testCases');
    expect(result.body.items[0]).not.toHaveProperty('statement');
  });
  it('deletes a draft and its cases, and returns 404 after deletion', async () => {
    const question = await create();
    await request(app.getHttpServer()).delete(`/api/questions/${question.id}`).expect(204);
    expect(await prisma.questionTestCase.count({ where: { questionId: question.id } })).toBe(0);
    await request(app.getHttpServer()).get(`/api/questions/${question.id}`).expect(404);
  });
  it('rejects empty updates and returns 404 for unknown identifiers', async () => {
    const question = await create();
    await request(app.getHttpServer()).patch(`/api/questions/${question.id}`).send({}).expect(400);
    const path = `/api/questions/${randomUUID()}`;
    await request(app.getHttpServer()).get(path).expect(404);
    await request(app.getHttpServer()).patch(path).send({ title: 'Novo título' }).expect(404);
    await request(app.getHttpServer())
      .post(path + '/publish')
      .expect(404);
    await request(app.getHttpServer()).delete(path).expect(404);
  });
  it('persists published content across application shutdown/reopening', async () => {
    const question = await create();
    await request(app.getHttpServer()).post(`/api/questions/${question.id}/publish`).expect(200);
    await app.close();
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
    prisma = app.get(PrismaService);
    expect(
      (await request(app.getHttpServer()).get(`/api/questions/${question.id}`).expect(200)).body
        .status,
    ).toBe('PUBLISHED');
  });
  it('sanitizes database failures without connecting to Judge0', async () => {
    const url = new URL(testUrl);
    url.port = '1';
    const database = new PrismaService(new ConfigService({ DATABASE_URL: url.toString() }));
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(database)
      .compile();
    const failedApp = module.createNestApplication({ logger: false });
    configureHttp(failedApp);
    await failedApp.init();
    try {
      const result = await request(failedApp.getHttpServer())
        .post('/api/questions')
        .send(body())
        .expect(503);
      expect(result.body.message).toBe('Não foi possível acessar o cadastro de questões.');
      expect(JSON.stringify(result.body)).not.toContain('postgresql:');
    } finally {
      await failedApp.close();
    }
  });
});
