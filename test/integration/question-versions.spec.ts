import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { UsersService } from '../../src/modules/users/users.service.js';
import { configureHttp } from '../../src/setup-http.js';
import {
  responseCookie,
  sessionClient,
  teacherSession,
  testPassword,
  type TestSession,
} from '../helpers/auth.js';
import { deleteQuestionFixtures } from '../helpers/questions.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
const testUrl = validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('B07 immutable published versions with disposable PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let teacher: TestSession;
  let other: TestSession;
  let student: TestSession;
  const ids: string[] = [];
  const path = (id: string) => `/api/questions/${id}`;
  const http = (actor = teacher) => sessionClient(app, actor);
  const body = () => ({
    title: `Soma ${randomUUID()}`,
    statement: 'Leia dois inteiros e imprima a soma.',
    learningObjective: 'Ler e somar inteiros.',
    inputDescription: 'Dois inteiros.',
    outputDescription: 'Um inteiro.',
    constraints: '-100 a 100.',
    starterCode: '# começar\n',
    testCases: [
      { stdin: ' ação 👩🏽‍💻 \n', expectedOutput: '', explanation: 'Saída vazia.' },
      { stdin: '1 2\n', expectedOutput: '3\n' },
    ],
  });
  async function open() {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const result = module.createNestApplication({ logger: false });
    configureHttp(result);
    await result.init();
    return result;
  }
  async function create(input: Record<string, unknown> = {}) {
    const response = await http()
      .post('/api/questions')
      .send({ ...body(), ...input })
      .expect(201);
    ids.push(response.body.id);
    return response.body;
  }
  const publish = (id: string) => http().post(path(id) + '/publish');
  const version = (id: string, number = 1) => http().get(path(id) + '/versions/' + number);
  beforeAll(async () => {
    app = await open();
    prisma = app.get(PrismaService);
    teacher = await teacherSession(app);
    other = await teacherSession(app);
    const user = await app
      .get(UsersService)
      .registerStudent(
        { name: 'Synthetic student', email: `${randomUUID()}@b07.example`, password: testPassword },
        'synthetic-fixture',
      );
    const csrf = await request(app.getHttpServer()).get('/api/auth/csrf').expect(200);
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Cookie', responseCookie(csrf))
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: user.email, password: testPassword })
      .expect(200);
    student = { userId: user.id, cookie: responseCookie(login), csrfToken: login.body.csrfToken };
  });
  afterAll(async () => {
    if (prisma) {
      await deleteQuestionFixtures(prisma, ids);
      await prisma.user.deleteMany({
        where: {
          id: {
            in: [teacher?.userId, other?.userId, student?.userId].filter(
              (id): id is string => !!id,
            ),
          },
        },
      });
    }
    await app?.close();
  });

  it('starts a draft with bounded defaults and no published versions', async () => {
    const question = await create();
    expect(question).toMatchObject({
      status: 'DRAFT',
      language: 'python3',
      latestVersionNumber: 0,
      publishedAt: null,
      cpuTimeLimitSeconds: 2,
      wallTimeLimitSeconds: 5,
      memoryLimitKb: 128000,
    });
    expect(
      (
        await http()
          .get(path(question.id) + '/versions')
          .expect(200)
      ).body,
    ).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
    await version(question.id).expect(404);
  });
  it('accepts lower limits and rejects a wall limit below CPU without saving any row', async () => {
    const before = await prisma.question.count({ where: { authorId: teacher.userId } });
    await http()
      .post('/api/questions')
      .send({ ...body(), cpuTimeLimitSeconds: 2, wallTimeLimitSeconds: 1 })
      .expect(400);
    expect(await prisma.question.count({ where: { authorId: teacher.userId } })).toBe(before);
    const question = await create({
      cpuTimeLimitSeconds: 1,
      wallTimeLimitSeconds: 1,
      memoryLimitKb: 16384,
    });
    expect(question).toMatchObject({
      cpuTimeLimitSeconds: 1,
      wallTimeLimitSeconds: 1,
      memoryLimitKb: 16384,
    });
    await http().patch(path(question.id)).send({ cpuTimeLimitSeconds: 2 }).expect(400);
    expect((await http().get(path(question.id)).expect(200)).body).toEqual(question);
  });
  it('validates partial limits against stored values and preserves other content', async () => {
    const question = await create();
    await http()
      .patch(path(question.id))
      .send({ wallTimeLimitSeconds: 1, title: 'Must not persist' })
      .expect(400);
    expect((await http().get(path(question.id)).expect(200)).body).toEqual(question);
    const edited = await http()
      .patch(path(question.id))
      .send({ cpuTimeLimitSeconds: 1, wallTimeLimitSeconds: 1, memoryLimitKb: 32000 })
      .expect(200);
    expect(edited.body.statement).toBe(question.statement);
    expect(edited.body).toMatchObject({
      cpuTimeLimitSeconds: 1,
      wallTimeLimitSeconds: 1,
      memoryLimitKb: 32000,
    });
  });
  it('snapshots every content/limit field and ordered cases with independent identities', async () => {
    const question = await create({
      cpuTimeLimitSeconds: 1,
      wallTimeLimitSeconds: 3,
      memoryLimitKb: 64000,
    });
    const published = await publish(question.id).expect(200);
    const snapshot = (await version(question.id).expect(200)).body;
    expect(published.body).toMatchObject({ status: 'PUBLISHED', latestVersionNumber: 1 });
    for (const key of [
      'title',
      'statement',
      'learningObjective',
      'inputDescription',
      'outputDescription',
      'constraints',
      'starterCode',
      'language',
      'cpuTimeLimitSeconds',
      'wallTimeLimitSeconds',
      'memoryLimitKb',
    ])
      expect(snapshot[key]).toEqual(question[key]);
    expect(snapshot).toMatchObject({
      questionId: question.id,
      number: 1,
      publishedAt: published.body.publishedAt,
    });
    expect(snapshot.testCases.map(({ id: _id, ...item }: { id: string }) => item)).toEqual(
      question.testCases.map(({ id: _id, ...item }: { id: string }) => item),
    );
    expect(snapshot.testCases[0].id).not.toBe(question.testCases[0].id);
    expect(snapshot).not.toHaveProperty('authorId');
    expect(snapshot).not.toHaveProperty('status');
    expect(snapshot.testCases[0]).not.toHaveProperty('questionVersionId');
  });
  it('leaves publication unchanged when repeated, including concurrent POSTs', async () => {
    const question = await create();
    const responses = await Promise.all([
      publish(question.id),
      publish(question.id),
      publish(question.id),
    ]);
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(responses[1].body).toEqual(responses[0].body);
    expect(responses[2].body).toEqual(responses[0].body);
    expect(await prisma.questionVersion.count({ where: { questionId: question.id } })).toBe(1);
    const snapshot = (await version(question.id).expect(200)).body;
    await publish(question.id).expect(200);
    expect((await version(question.id).expect(200)).body).toEqual(snapshot);
  });
  it('opens a new draft explicitly and repeated opening never overwrites edits', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const snapshot = (await version(question.id).expect(200)).body;
    await http().patch(path(question.id)).send({ title: 'Needs a draft' }).expect(409);
    const draft = await http()
      .post(path(question.id) + '/draft')
      .expect(200);
    expect(draft.body).toMatchObject({
      status: 'DRAFT',
      latestVersionNumber: 1,
      publishedAt: null,
      title: question.title,
    });
    const edited = await http()
      .patch(path(question.id))
      .send({ title: 'Draft under construction' })
      .expect(200);
    expect(
      (
        await http()
          .post(path(question.id) + '/draft')
          .expect(200)
      ).body,
    ).toEqual(edited.body);
    expect((await version(question.id).expect(200)).body).toEqual(snapshot);
  });
  it('preserves version 1 while publishing changed content, cases and limits as version 2', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const first = (await version(question.id).expect(200)).body;
    await http()
      .post(path(question.id) + '/draft')
      .expect(200);
    const changes = {
      title: 'Soma — segunda versão',
      statement: 'Leia três inteiros e imprima a soma.',
      starterCode: '# novo modelo\n',
      cpuTimeLimitSeconds: 1,
      wallTimeLimitSeconds: 3,
      memoryLimitKb: 64000,
      testCases: [{ stdin: '1 2 3\n', expectedOutput: '6\n', explanation: 'Três valores.' }],
    };
    await http().patch(path(question.id)).send(changes).expect(200);
    const published = await publish(question.id).expect(200);
    expect(published.body.latestVersionNumber).toBe(2);
    const second = (await version(question.id, 2).expect(200)).body;
    expect(second).toMatchObject({ ...changes, number: 2 });
    expect(second.id).not.toBe(first.id);
    expect((await version(question.id).expect(200)).body).toEqual(first);
    expect(
      await prisma.questionVersionTestCase.count({
        where: { questionVersion: { questionId: question.id } },
      }),
    ).toBe(3);
  });
  it('keeps old published cases intact even when the current draft battery is cleared', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const first = (await version(question.id).expect(200)).body;
    await http()
      .post(path(question.id) + '/draft')
      .expect(200);
    await http().patch(path(question.id)).send({ testCases: [] }).expect(200);
    await publish(question.id).expect(409);
    expect((await version(question.id).expect(200)).body).toEqual(first);
    expect((await http().get(path(question.id)).expect(200)).body.latestVersionNumber).toBe(1);
    expect(await prisma.questionVersion.count({ where: { questionId: question.id } })).toBe(1);
  });
  it('does not expose published version mutation routes and refuses deleting a revised aggregate', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const first = (await version(question.id).expect(200)).body;
    await http()
      .patch(path(question.id) + '/versions/1')
      .send({ title: 'Injected' })
      .expect(404);
    await http()
      .delete(path(question.id) + '/versions/1')
      .expect(404);
    await http()
      .post(path(question.id) + '/draft')
      .expect(200);
    await http().delete(path(question.id)).expect(409);
    expect((await version(question.id).expect(200)).body).toEqual(first);
  });
  it('still deletes a never-published draft and its draft cases', async () => {
    const question = await create();
    await http().delete(path(question.id)).expect(204);
    expect(await prisma.questionTestCase.count({ where: { questionId: question.id } })).toBe(0);
    await http()
      .get(path(question.id) + '/versions')
      .expect(404);
  });
  it('scopes version lists, details and draft opening to the author and denies students', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    await http(other)
      .get(path(question.id) + '/versions')
      .expect(404);
    await http(other)
      .get(path(question.id) + '/versions/1')
      .expect(404);
    await http(other)
      .post(path(question.id) + '/draft')
      .expect(404);
    await http(student)
      .get(path(question.id) + '/versions')
      .expect(403);
    await http(student)
      .get(path(question.id) + '/versions/1')
      .expect(403);
    await http(student)
      .post(path(question.id) + '/draft')
      .expect(403);
    expect((await http().get(path(question.id)).expect(200)).body.status).toBe('PUBLISHED');
  });
  it('returns bounded version summaries in descending order without statement or test data', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    await http()
      .post(path(question.id) + '/draft')
      .expect(200);
    await publish(question.id).expect(200);
    const page1 = (
      await http()
        .get(path(question.id) + '/versions?pageSize=1')
        .expect(200)
    ).body;
    const page2 = (
      await http()
        .get(path(question.id) + '/versions?pageSize=1&page=2')
        .expect(200)
    ).body;
    expect(page1).toMatchObject({ total: 2, page: 1, pageSize: 1 });
    expect(page1.items[0]).toMatchObject({ number: 2, testCaseCount: 2 });
    expect(page2.items[0].number).toBe(1);
    expect(page1.items[0]).not.toHaveProperty('testCases');
    expect(page1.items[0]).not.toHaveProperty('statement');
    expect(
      (
        await http()
          .get(path(question.id) + '/versions?pageSize=1&page=3')
          .expect(200)
      ).body.items,
    ).toEqual([]);
    await version(question.id, 99).expect(404);
    await http()
      .get(path(randomUUID()) + '/versions')
      .expect(404);
  });
  it('serializes edit/publication so the snapshot contains one complete revision', async () => {
    const question = await create();
    const change = {
      title: 'Atomic revision',
      starterCode: '# atomic\n',
      testCases: [{ stdin: '9', expectedOutput: '18' }],
    };
    const [edit, published] = await Promise.all([
      http().patch(path(question.id)).send(change),
      publish(question.id),
    ]);
    expect(published.status).toBe(200);
    expect([200, 409]).toContain(edit.status);
    const first = (await version(question.id).expect(200)).body;
    expect(first.title).toBe(edit.status === 200 ? change.title : question.title);
    expect(first.starterCode).toBe(edit.status === 200 ? change.starterCode : question.starterCode);
    expect(first.testCases.map((item: { stdin: string }) => item.stdin)).toEqual(
      edit.status === 200 ? ['9'] : question.testCases.map((item: { stdin: string }) => item.stdin),
    );
  });
  it('never commits an empty snapshot in a concurrent clear/publication race', async () => {
    const question = await create();
    const responses = await Promise.all([
      http().patch(path(question.id)).send({ testCases: [] }),
      publish(question.id),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const rows = await prisma.questionVersion.findMany({
      where: { questionId: question.id },
      include: { testCases: true },
    });
    expect(rows).toHaveLength(responses[1].status === 200 ? 1 : 0);
    if (rows.length) expect(rows[0].testCases).toHaveLength(2);
  });
  it('rolls back the full snapshot if a later version case insert fails', async () => {
    const question = await create();
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b07_reject_case() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."position" = 2 THEN RAISE EXCEPTION 'synthetic version case failure'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b07_reject BEFORE INSERT ON "QuestionVersionTestCase" FOR EACH ROW EXECUTE FUNCTION b07_reject_case()`,
    );
    try {
      const failed = await publish(question.id).expect(503);
      expect(failed.body.message).toBe('Não foi possível acessar o cadastro de questões.');
      expect(await prisma.questionVersion.count({ where: { questionId: question.id } })).toBe(0);
      expect((await http().get(path(question.id)).expect(200)).body).toEqual(question);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER b07_reject ON "QuestionVersionTestCase"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION b07_reject_case()`);
    }
    await publish(question.id).expect(200);
    expect((await version(question.id).expect(200)).body.number).toBe(1);
  });
  it('rolls back versions and copied cases if updating the aggregate fails last', async () => {
    const question = await create();
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b07_reject_publication() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."status" = 'PUBLISHED' THEN RAISE EXCEPTION 'synthetic publication failure'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b07_publication BEFORE UPDATE ON "Question" FOR EACH ROW EXECUTE FUNCTION b07_reject_publication()`,
    );
    try {
      await publish(question.id).expect(503);
      expect(await prisma.questionVersion.count({ where: { questionId: question.id } })).toBe(0);
      expect(
        await prisma.questionVersionTestCase.count({
          where: { questionVersion: { questionId: question.id } },
        }),
      ).toBe(0);
      expect((await http().get(path(question.id)).expect(200)).body).toEqual(question);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER b07_publication ON "Question"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION b07_reject_publication()`);
    }
  });
  it('enforces version uniqueness, restrictive relationships and safe limits at the database boundary', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const stored = await prisma.questionVersion.findUniqueOrThrow({
      where: { questionId_number: { questionId: question.id, number: 1 } },
    });
    const { id: _id, ...copy } = stored;
    await expect(prisma.questionVersion.create({ data: copy })).rejects.toMatchObject({
      code: 'P2002',
    });
    await expect(prisma.question.delete({ where: { id: question.id } })).rejects.toMatchObject({
      code: 'P2003',
    });
    await expect(prisma.questionVersion.delete({ where: { id: stored.id } })).rejects.toMatchObject(
      { code: 'P2003' },
    );
    await expect(
      prisma.question.update({ where: { id: question.id }, data: { memoryLimitKb: 128001 } }),
    ).rejects.toBeDefined();
    expect((await version(question.id).expect(200)).body.memoryLimitKb).toBe(128000);
  });
  it('retains the version history and current draft across application restart', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const first = (await version(question.id).expect(200)).body;
    await http()
      .post(path(question.id) + '/draft')
      .expect(200);
    const edited = await http()
      .patch(path(question.id))
      .send({ title: 'Persisted next draft' })
      .expect(200);
    await app.close();
    app = await open();
    prisma = app.get(PrismaService);
    expect((await version(question.id).expect(200)).body).toEqual(first);
    expect((await http().get(path(question.id)).expect(200)).body).toEqual(edited.body);
  });

  it('backfills actual Q01 publications without changing IDs, timestamps, authorless records or draft data', async () => {
    const pool = new Pool({ connectionString: testUrl });
    const connection = await pool.connect();
    const publishedId = randomUUID();
    const draftId = randomUUID();
    const caseId = randomUUID();
    const timestamp = new Date('2026-11-07T12:00:00.000Z');
    try {
      await connection.query('BEGIN');
      await connection.query('CREATE SCHEMA b07_migration_probe');
      await connection.query('SET LOCAL search_path TO b07_migration_probe');
      for (const name of [
        '20261107000200_users',
        '20261107000400_questions',
        '20261110000100_auth_sessions',
      ]) {
        await connection.query(await readFile(`prisma/migrations/${name}/migration.sql`, 'utf8'));
      }
      await connection.query(
        `INSERT INTO "Question" ("id","title","statement","status","publishedAt","createdAt","updatedAt") VALUES ($1,'Legacy published','Legacy statement', 'PUBLISHED',$3,$3,$3),($2,'Legacy draft','Legacy draft statement','DRAFT',NULL,$3,$3)`,
        [publishedId, draftId, timestamp],
      );
      await connection.query(
        `INSERT INTO "QuestionTestCase" ("id","questionId","position","stdin","expectedOutput","explanation") VALUES ($1,$2,1,' ação 👩🏽‍💻 ','','Preservar vazios')`,
        [caseId, publishedId],
      );
      await connection.query(
        await readFile('prisma/migrations/20261114000200_question_versions/migration.sql', 'utf8'),
      );
      const roots = await connection.query(`SELECT * FROM "Question" ORDER BY "title"`);
      expect(roots.rows.find((row) => row.id === draftId)).toMatchObject({
        status: 'DRAFT',
        latestVersionNumber: 0,
        authorId: null,
      });
      const legacy = roots.rows.find((row) => row.id === publishedId);
      expect(legacy).toMatchObject({
        status: 'PUBLISHED',
        latestVersionNumber: 1,
        authorId: null,
        cpuTimeLimitSeconds: 2,
      });
      expect(legacy.updatedAt).toEqual(timestamp);
      expect(legacy.createdAt).toEqual(timestamp);
      const versions = await connection.query(`SELECT * FROM "QuestionVersion"`);
      expect(versions.rows).toHaveLength(1);
      expect(versions.rows[0]).toMatchObject({
        questionId: publishedId,
        number: 1,
        title: 'Legacy published',
        publishedAt: timestamp,
      });
      const cases = await connection.query(`SELECT * FROM "QuestionVersionTestCase"`);
      expect(cases.rows).toHaveLength(1);
      expect(cases.rows[0]).toMatchObject({ stdin: ' ação 👩🏽‍💻 ', expectedOutput: '', position: 1 });
      expect(cases.rows[0].id).not.toBe(caseId);
      expect((await connection.query(`SELECT "id" FROM "QuestionTestCase"`)).rows).toEqual([
        { id: caseId },
      ]);
    } finally {
      await connection.query('ROLLBACK');
      connection.release();
      await pool.end();
    }
  });
});
