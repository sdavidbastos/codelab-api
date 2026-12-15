import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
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

describe('B08 private test batteries with disposable PostgreSQL and real sessions', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let teacher: TestSession;
  let other: TestSession;
  let student: TestSession;
  const ids: string[] = [];
  const path = (id: string) => `/api/questions/${id}`;
  const http = (actor = teacher) => sessionClient(app, actor);
  const marker = 'B08_PRIVATE_ação_👩🏽‍💻';
  const mixedCases = () => [
    {
      visibility: 'HIDDEN',
      stdin: marker + '_1',
      expectedOutput: marker + '_expected',
      explanation: marker + '_explanation',
    },
    {
      visibility: 'PUBLIC',
      stdin: '1 2\n',
      expectedOutput: '3\n',
      explanation: 'Exemplo da soma.',
    },
    {
      visibility: 'HIDDEN',
      stdin: marker + '_2',
      expectedOutput: '',
      explanation: marker + '_empty',
    },
    { visibility: 'PUBLIC', stdin: '', expectedOutput: '', explanation: 'Vazio é válido.' },
  ];
  const body = () => ({
    title: `B08 ${randomUUID()}`,
    statement: 'Leia dois inteiros e imprima a soma.',
    testCases: mixedCases(),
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
  const preview = (id: string, number = 1) =>
    http().get(path(id) + '/versions/' + number + '/preview');
  beforeAll(async () => {
    app = await open();
    prisma = app.get(PrismaService);
    teacher = await teacherSession(app);
    other = await teacherSession(app);
    const user = await app
      .get(UsersService)
      .registerStudent(
        { name: 'Synthetic student', email: `${randomUUID()}@b08.example`, password: testPassword },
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

  it('defaults legacy request cases to PUBLIC and fixes the comparison policy explicitly', async () => {
    const question = await create({ testCases: [{ stdin: '  ação \n', expectedOutput: '' }] });
    expect(question.comparisonPolicy).toBe('judge0_text_rstrip_v1');
    expect(question.testCases[0]).toMatchObject({
      visibility: 'PUBLIC',
      stdin: '  ação \n',
      expectedOutput: '',
    });
    await publish(question.id).expect(200);
    expect((await version(question.id).expect(200)).body.comparisonPolicy).toBe(
      'judge0_text_rstrip_v1',
    );
  });
  it('persists mixed visibility and full private content exclusively in the author view', async () => {
    const question = await create();
    expect(question.testCases).toHaveLength(4);
    expect(question.testCases[0]).toMatchObject(mixedCases()[0]);
    const stored = await prisma.question.findUniqueOrThrow({
      where: { id: question.id },
      include: { testCases: { orderBy: { position: 'asc' } } },
    });
    expect(stored.testCases.map((item) => item.visibility)).toEqual([
      'HIDDEN',
      'PUBLIC',
      'HIDDEN',
      'PUBLIC',
    ]);
    expect((await http().get(path(question.id)).expect(200)).body).toEqual(question);
  });
  it('allows private-only drafts but refuses publication without at least one public example', async () => {
    const question = await create({ testCases: [mixedCases()[0]] });
    await publish(question.id).expect(409);
    expect(await prisma.questionVersion.count({ where: { questionId: question.id } })).toBe(0);
    expect((await http().get(path(question.id)).expect(200)).body).toEqual(question);
  });
  it('rejects duplicate input across visibilities atomically on creation and replacement', async () => {
    const testCases = [
      { stdin: 'same', expectedOutput: '1', visibility: 'PUBLIC' },
      { stdin: 'same', expectedOutput: '2', visibility: 'HIDDEN' },
    ];
    const before = await prisma.question.count({ where: { authorId: teacher.userId } });
    await http()
      .post('/api/questions')
      .send({ ...body(), testCases })
      .expect(400);
    expect(await prisma.question.count({ where: { authorId: teacher.userId } })).toBe(before);
    const question = await create();
    await http()
      .patch(path(question.id))
      .send({ title: 'Must not persist', testCases })
      .expect(400);
    expect((await http().get(path(question.id)).expect(200)).body).toEqual(question);
  });
  it('prevents an older client from silently making stored hidden cases public', async () => {
    const question = await create();
    const testCases = mixedCases().map(({ visibility: _visibility, ...item }) => item);
    const response = await http()
      .patch(path(question.id))
      .send({ title: 'Must not persist', testCases })
      .expect(409);
    expect(response.body.message).toContain('visibilidade');
    expect((await http().get(path(question.id)).expect(200)).body).toEqual(question);
    await http().patch(path(question.id)).send({ title: 'Only title changes' }).expect(200);
    expect((await http().get(path(question.id)).expect(200)).body.testCases).toEqual(
      question.testCases,
    );
  });
  it('snapshots visibility and policy, preserving version 1 when a case becomes public in version 2', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const first = (await version(question.id).expect(200)).body;
    expect(first.testCases.map((item: { visibility: string }) => item.visibility)).toEqual([
      'HIDDEN',
      'PUBLIC',
      'HIDDEN',
      'PUBLIC',
    ]);
    expect(first.comparisonPolicy).toBe('judge0_text_rstrip_v1');
    const firstPreview = (await preview(question.id).expect(200)).body;
    await http()
      .post(path(question.id) + '/draft')
      .expect(200);
    const cases = mixedCases();
    cases[0].visibility = 'PUBLIC';
    await http()
      .patch(path(question.id))
      .send({ comparisonPolicy: 'judge0_text_rstrip_v1', testCases: cases })
      .expect(200);
    await publish(question.id).expect(200);
    expect((await version(question.id).expect(200)).body).toEqual(first);
    expect((await preview(question.id).expect(200)).body).toEqual(firstPreview);
    expect((await preview(question.id, 2).expect(200)).body.testCases).toHaveLength(3);
  });
  it('preview contains only public cases, no positional gaps or private IDs/content/metadata', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const full = (await version(question.id).expect(200)).body;
    const response = await preview(question.id).expect(200);
    const projected = response.body;
    expect(response.headers['cache-control']).toBe('no-store');
    expect(projected.testCases).toEqual(
      full.testCases
        .filter((item: { visibility: string }) => item.visibility === 'PUBLIC')
        .map(
          (
            { visibility: _visibility, ...item }: { visibility: string; position: number },
            index: number,
          ) => ({ ...item, position: index + 1 }),
        ),
    );
    expect(projected.comparisonDescription).toContain('Não há tolerância numérica');
    const json = JSON.stringify(projected);
    expect(json).not.toContain(marker);
    for (const item of full.testCases.filter(
      (item: { visibility: string }) => item.visibility === 'HIDDEN',
    ))
      expect(json).not.toContain(item.id);
    for (const field of [
      'authorId',
      'visibility',
      'judgeToken',
      'testCaseCount',
      'hiddenTestCaseCount',
      'stdout',
      'stderr',
      'compile_output',
      'message',
    ])
      expect(projected).not.toHaveProperty(field);
  });
  it('denies guest/student/other-author access to private content, previews, metadata and edits', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    for (const suffix of ['', '/versions', '/versions/1', '/versions/1/preview']) {
      for (const [pending, status] of [
        [http(other).get(path(question.id) + suffix), 404],
        [http(student).get(path(question.id) + suffix), 403],
        [request(app.getHttpServer()).get(path(question.id) + suffix), 401],
      ] as const) {
        const response = await pending.expect(status);
        expect(JSON.stringify(response.body)).not.toContain(marker);
      }
    }
    await http(other)
      .post(path(question.id) + '/draft')
      .expect(404);
    await http(student).patch(path(question.id)).send({ testCases: [] }).expect(403);
    expect((await version(question.id).expect(200)).body.testCases).toHaveLength(4);
    await preview(randomUUID()).expect(404);
    await preview(question.id, 2).expect(404);
  });
  it('lists only authorized summaries and counts, without private case values or nested objects', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const own = (
      await http()
        .get('/api/questions?search=' + encodeURIComponent(question.title))
        .expect(200)
    ).body;
    expect(own.items).toHaveLength(1);
    expect(own.items[0].testCaseCount).toBe(4);
    expect(own.items[0].comparisonPolicy).toBe('judge0_text_rstrip_v1');
    expect(JSON.stringify(own)).not.toContain(marker);
    expect(own.items[0]).not.toHaveProperty('testCases');
    const versions = (
      await http()
        .get(path(question.id) + '/versions')
        .expect(200)
    ).body;
    expect(versions.items[0]).toMatchObject({
      testCaseCount: 4,
      comparisonPolicy: 'judge0_text_rstrip_v1',
    });
    expect(JSON.stringify(versions)).not.toContain(marker);
    expect(
      (
        await http(other)
          .get('/api/questions?search=' + encodeURIComponent(question.title))
          .expect(200)
      ).body.total,
    ).toBe(0);
  });
  it('serializes visibility edits against publication so there is no mixed battery or policy', async () => {
    const question = await create();
    const testCases = [
      { visibility: 'PUBLIC', stdin: 'new-public', expectedOutput: 'new-result' },
      { visibility: 'HIDDEN', stdin: 'new-private', expectedOutput: '' },
    ];
    const [edit, publication] = await Promise.all([
      http().patch(path(question.id)).send({ testCases }),
      publish(question.id),
    ]);
    expect(publication.status).toBe(200);
    expect([200, 409]).toContain(edit.status);
    const full = (await version(question.id).expect(200)).body;
    expect(
      full.testCases.map((item: { stdin: string; visibility: string }) => ({
        stdin: item.stdin,
        visibility: item.visibility,
      })),
    ).toEqual(
      (edit.status === 200 ? testCases : mixedCases()).map((item) => ({
        stdin: item.stdin,
        visibility: item.visibility,
      })),
    );
    expect((await preview(question.id).expect(200)).body.testCases).toHaveLength(
      edit.status === 200 ? 1 : 2,
    );
  });
  it('rolls back private case replacement failures without echoing hidden data', async () => {
    const question = await create();
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b08_reject_case() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."visibility" = 'HIDDEN' THEN RAISE EXCEPTION 'private database error'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b08_reject BEFORE INSERT ON "QuestionTestCase" FOR EACH ROW EXECUTE FUNCTION b08_reject_case()`,
    );
    try {
      const response = await http()
        .patch(path(question.id))
        .send({ title: 'Must not persist', testCases: mixedCases() })
        .expect(503);
      expect(response.body.message).toBe('Não foi possível acessar o cadastro de questões.');
      expect(JSON.stringify(response.body)).not.toContain(marker);
      expect(JSON.stringify(response.body)).not.toContain('private database error');
      expect((await http().get(path(question.id)).expect(200)).body).toEqual(question);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER b08_reject ON "QuestionTestCase"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION b08_reject_case()`);
    }
  });
  it('retains private snapshots and the filtered preview after restart', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const full = (await version(question.id).expect(200)).body;
    const projected = (await preview(question.id).expect(200)).body;
    await app.close();
    app = await open();
    prisma = app.get(PrismaService);
    expect((await version(question.id).expect(200)).body).toEqual(full);
    expect((await preview(question.id).expect(200)).body).toEqual(projected);
  });
  it('database enums reject unsupported policies and visibility without altering a published snapshot', async () => {
    const question = await create();
    await publish(question.id).expect(200);
    const before = (await version(question.id).expect(200)).body;
    await expect(
      prisma.$executeRaw`UPDATE "QuestionVersion" SET "comparisonPolicy" = 'unsupported' WHERE "questionId" = ${question.id}::uuid`,
    ).rejects.toBeDefined();
    await expect(
      prisma.$executeRaw`UPDATE "QuestionVersionTestCase" SET "visibility" = 'unknown' WHERE "questionVersionId" = ${before.id}::uuid`,
    ).rejects.toBeDefined();
    expect((await version(question.id).expect(200)).body).toEqual(before);
  });
  it('applies migration defaults to actual B07 records preserving original IDs, data and timestamps', async () => {
    const pool = new Pool({ connectionString: testUrl });
    const connection = await pool.connect();
    const id = randomUUID();
    const caseId = randomUUID();
    const timestamp = new Date('2026-11-14T12:00:00.000Z');
    try {
      await connection.query('BEGIN');
      await connection.query('CREATE SCHEMA b08_migration_probe');
      await connection.query('SET LOCAL search_path TO b08_migration_probe');
      for (const name of [
        '20261107000200_users',
        '20261107000400_questions',
        '20261110000100_auth_sessions',
        '20261114000200_question_versions',
      ]) {
        await connection.query(await readFile(`prisma/migrations/${name}/migration.sql`, 'utf8'));
      }
      await connection.query(
        `INSERT INTO "Question" ("id","title","statement","status","publishedAt","createdAt","updatedAt","latestVersionNumber") VALUES ($1,'Legacy published','Legacy statement','PUBLISHED',$2,$2,$2,1)`,
        [id, timestamp],
      );
      await connection.query(
        `INSERT INTO "QuestionTestCase" ("id","questionId","position","stdin","expectedOutput","explanation") VALUES ($1,$2,1,' ação 👩🏽‍💻 ','','Preservar vazios')`,
        [caseId, id],
      );
      await connection.query(
        `INSERT INTO "QuestionVersion" ("id","questionId","number","title","statement","learningObjective","inputDescription","outputDescription","constraints","starterCode","language","cpuTimeLimitSeconds","wallTimeLimitSeconds","memoryLimitKb","publishedAt") SELECT "id","id",1,"title","statement","learningObjective","inputDescription","outputDescription","constraints","starterCode","language","cpuTimeLimitSeconds","wallTimeLimitSeconds","memoryLimitKb","publishedAt" FROM "Question"`,
      );
      await connection.query(
        `INSERT INTO "QuestionVersionTestCase" ("id","questionVersionId","position","stdin","expectedOutput","explanation") SELECT "id","questionId","position","stdin","expectedOutput","explanation" FROM "QuestionTestCase"`,
      );
      const tables = ['Question', 'QuestionVersion', 'QuestionTestCase', 'QuestionVersionTestCase'];
      const before = [];
      for (const name of tables) before.push(await connection.query(`SELECT * FROM "${name}"`));
      await connection.query(
        await readFile(
          'prisma/migrations/20261119000100_test_case_visibility/migration.sql',
          'utf8',
        ),
      );
      for (const [index, name] of tables.entries()) {
        const after = (await connection.query(`SELECT * FROM "${name}"`)).rows;
        const field = name.endsWith('TestCase') ? 'visibility' : 'comparisonPolicy';
        expect(after[0][field]).toBe(field === 'visibility' ? 'PUBLIC' : 'judge0_text_rstrip_v1');
        expect(after.map(({ [field]: _added, ...row }) => row)).toEqual(before[index].rows);
      }
    } finally {
      await connection.query('ROLLBACK');
      connection.release();
      await pool.end();
    }
  });
});
