import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { PasswordService } from '../../src/modules/users/password.service.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { configureHttp } from '../../src/setup-http.js';
import { responseCookie, sessionClient, testPassword, type TestSession } from '../helpers/auth.js';
import { deleteQuestionFixtures } from '../helpers/questions.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
const testUrl = validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('B09 classroom activities with real sessions and disposable PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let teacher: TestSession;
  let other: TestSession;
  let student: TestSession;
  let otherStudent: TestSession;
  const users: string[] = [];
  const classrooms: string[] = [];
  const questions: string[] = [];
  const activities: string[] = [];
  const emails = new Map<string, string>();
  const secret = 'B09_PRIVATE_ação_👩🏽‍💻';
  const listPath = (id: string) => `/api/classrooms/${id}/activities`;
  const detailPath = (id: string) => `/api/activities/${id}`;
  const http = (actor = teacher) => sessionClient(app, actor);
  async function open(database?: PrismaService) {
    const builder = Test.createTestingModule({ imports: [AppModule] });
    if (database)
      builder
        .overrideProvider(PrismaService)
        .useValue(database)
        .overrideProvider(AuthService)
        .useValue({
          resolve: async () => ({
            token: teacher.cookie.split('=')[1],
            tokenHash: 'e'.repeat(64),
            expiresAt: new Date(Date.now() + 60000),
            user: {
              id: teacher.userId,
              name: 'Synthetic teacher',
              email: emails.get(teacher.userId),
              role: 'TEACHER',
            },
          }),
          checkRequestOrigin: () => {},
        });
    const module = await builder.compile();
    const result = module.createNestApplication({ logger: false });
    configureHttp(result);
    await result.init();
    return result;
  }
  async function classroom(actor = teacher) {
    const response = await http(actor)
      .post('/api/classrooms')
      .send({ name: `LP1 ${randomUUID()}` })
      .expect(201);
    const id: unknown = response.body.id;
    if (typeof id !== 'string') throw new Error('Invalid synthetic classroom ID');
    classrooms.push(id);
    return id;
  }
  async function published(actor = teacher) {
    const created = await http(actor)
      .post('/api/questions')
      .send({
        title: `Soma ${randomUUID()}`,
        statement: 'Leia dois inteiros e imprima sua soma.',
        testCases: [
          {
            visibility: 'HIDDEN',
            stdin: secret,
            expectedOutput: secret + '_expected',
            explanation: secret + '_explanation',
          },
          {
            visibility: 'PUBLIC',
            stdin: '1 2\n',
            expectedOutput: '3\n',
            explanation: 'Exemplo da soma.',
          },
        ],
      })
      .expect(201);
    questions.push(created.body.id);
    await http(actor).post(`/api/questions/${created.body.id}/publish`).expect(200);
    return (await http(actor).get(`/api/questions/${created.body.id}/versions/1`).expect(200)).body;
  }
  async function create(
    classroomId: string,
    questionVersionId: string,
    extra: Record<string, unknown> = {},
  ) {
    const response = await http()
      .post(listPath(classroomId))
      .send({
        title: `Atividade ${randomUUID()}`,
        description: 'Orientação pública — ação 👩🏽‍💻\n',
        questionVersionId,
        ...extra,
      })
      .expect(201);
    activities.push(response.body.id);
    return response.body;
  }
  async function setup(enrolled = false) {
    const classroomId = await classroom();
    const version = await published();
    if (enrolled) await enroll(classroomId);
    return { classroomId, version, activity: await create(classroomId, version.id) };
  }
  const enroll = (id: string, actor = student) =>
    http()
      .post(`/api/classrooms/${id}/enrollments`)
      .send({ email: emails.get(actor.userId) })
      .expect(201);
  const start = (id: string, actor = teacher) => http(actor).post(detailPath(id) + '/open');
  const close = (id: string, actor = teacher) => http(actor).post(detailPath(id) + '/close');

  beforeAll(async () => {
    app = await open();
    prisma = app.get(PrismaService);
    const passwordHash = await app.get(PasswordService).hash(testPassword);
    async function account(role: 'TEACHER' | 'STUDENT'): Promise<TestSession> {
      const user = await prisma.user.create({
        data: {
          name: `Synthetic ${role}`,
          email: `${randomUUID()}@b09.example`,
          passwordHash,
          role,
        },
      });
      users.push(user.id);
      emails.set(user.id, user.email);
      const csrf = await request(app.getHttpServer()).get('/api/auth/csrf').expect(200);
      const login = await request(app.getHttpServer())
        .post('/api/auth/login')
        .set('Cookie', responseCookie(csrf))
        .set('X-CSRF-Token', csrf.body.csrfToken)
        .send({ email: user.email, password: testPassword })
        .expect(200);
      return { userId: user.id, cookie: responseCookie(login), csrfToken: login.body.csrfToken };
    }
    teacher = await account('TEACHER');
    other = await account('TEACHER');
    student = await account('STUDENT');
    otherStudent = await account('STUDENT');
  });
  afterAll(async () => {
    if (prisma) {
      await prisma.activity.deleteMany({ where: { id: { in: activities } } });
      await deleteQuestionFixtures(prisma, questions);
      await prisma.enrollment.deleteMany({ where: { classroomId: { in: classrooms } } });
      await prisma.classroom.deleteMany({ where: { id: { in: classrooms } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
  });

  it('creates a DRAFT linked to a published version and the actor-owned classroom, without private fields', async () => {
    const { activity, version, classroomId } = await setup();
    expect(activity).toMatchObject({
      status: 'DRAFT',
      openedAt: null,
      closedAt: null,
      classroom: { id: classroomId },
      questionVersion: { id: version.id, number: 1, comparisonPolicy: 'judge0_text_rstrip_v1' },
    });
    expect(activity.description).toBe('Orientação pública — ação 👩🏽‍💻\n');
    expect(JSON.stringify(activity)).not.toContain(secret);
    expect(activity).not.toHaveProperty('teacherId');
    expect(activity.questionVersion).not.toHaveProperty('testCases');
    const stored = await prisma.activity.findUniqueOrThrow({ where: { id: activity.id } });
    expect(stored).toMatchObject({
      classroomId,
      questionVersionId: version.id,
      status: 'DRAFT',
      openedAt: null,
      closedAt: null,
    });
  });
  it('hides drafts from an enrolled student in both direct access and list totals', async () => {
    const { classroomId, activity } = await setup(true);
    await http(student).get(detailPath(activity.id)).expect(404);
    expect((await http(student).get(listPath(classroomId)).expect(200)).body).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
    expect((await http().get(listPath(classroomId)).expect(200)).body.total).toBe(1);
    await http().get(detailPath(activity.id)).expect(200);
  });
  it('opens explicitly and repeated opening preserves all state/dates', async () => {
    const { activity } = await setup(true);
    const opened = (await start(activity.id).expect(200)).body;
    expect(opened).toMatchObject({ status: 'OPEN', closedAt: null });
    expect(Date.parse(opened.openedAt)).not.toBeNaN();
    expect((await start(activity.id).expect(200)).body).toEqual(opened);
    expect((await http(student).get(detailPath(activity.id)).expect(200)).body.status).toBe('OPEN');
  });
  it('serves only public version content to the enrolled student, renumbered without hidden IDs/values', async () => {
    const { activity, version } = await setup(true);
    await start(activity.id).expect(200);
    const response = await http(student).get(detailPath(activity.id)).expect(200);
    const detail = response.body;
    expect(detail.questionVersion).toMatchObject({
      id: version.id,
      number: 1,
      comparisonPolicy: 'judge0_text_rstrip_v1',
      testCases: [{ position: 1, stdin: '1 2\n', expectedOutput: '3\n' }],
    });
    expect(detail.questionVersion.testCases).toHaveLength(1);
    const json = JSON.stringify(detail);
    expect(json).not.toContain(secret);
    expect(json).not.toContain(version.testCases[0].id);
    for (const forbidden of [
      'authorId',
      'judgeToken',
      'visibility',
      'stdout',
      'stderr',
      'testCaseCount',
      'hiddenTestCaseCount',
    ])
      expect(detail.questionVersion).not.toHaveProperty(forbidden);
    expect(Object.keys(detail.questionVersion.testCases[0]).sort()).toEqual([
      'expectedOutput',
      'explanation',
      'id',
      'position',
      'stdin',
    ]);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['pragma']).toBe('no-cache');
    expect((await http().get(detailPath(activity.id)).expect(200)).body).toEqual(detail);
  });
  it('closes explicitly, keeps read access and never reopens or changes dates on repeated close', async () => {
    const { activity } = await setup(true);
    const opened = (await start(activity.id).expect(200)).body;
    const closed = (await close(activity.id).expect(200)).body;
    expect(closed).toMatchObject({ status: 'CLOSED', openedAt: opened.openedAt });
    expect(Date.parse(closed.closedAt)).toBeGreaterThanOrEqual(Date.parse(closed.openedAt));
    expect((await close(activity.id).expect(200)).body).toEqual(closed);
    await start(activity.id).expect(409);
    expect((await http(student).get(detailPath(activity.id)).expect(200)).body.status).toBe(
      'CLOSED',
    );
    expect((await http().get(detailPath(activity.id)).expect(200)).body.closedAt).toBe(
      closed.closedAt,
    );
  });
  it('cannot close a draft or change immutable binding/content through unimplemented edit routes', async () => {
    const { activity } = await setup();
    await close(activity.id).expect(409);
    await http()
      .patch(detailPath(activity.id))
      .send({ title: 'Mutated', classroomId: randomUUID(), questionVersionId: randomUUID() })
      .expect(404);
    await http().delete(detailPath(activity.id)).expect(404);
    expect((await http().get(listPath(activity.classroom.id)).expect(200)).body.items[0]).toEqual(
      activity,
    );
  });
  it('denies cross-author, non-member, guest and student authoring actions without revealing the resource', async () => {
    const { classroomId, activity } = await setup(true);
    await start(activity.id).expect(200);
    for (const path of [detailPath(activity.id), listPath(classroomId)]) {
      for (const [pending, status] of [
        [http(other).get(path), 404],
        [http(otherStudent).get(path), 404],
        [request(app.getHttpServer()).get(path), 401],
      ] as const) {
        const response = await pending.expect(status);
        expect(JSON.stringify(response.body)).not.toContain(secret);
      }
    }
    await start(activity.id, other).expect(404);
    await close(activity.id, other).expect(404);
    await start(activity.id, student).expect(403);
    await close(activity.id, student).expect(403);
    await http(student)
      .post(listPath(classroomId))
      .send({ title: 'Student injection', questionVersionId: activity.questionVersion.id })
      .expect(403);
    expect((await http().get(detailPath(activity.id)).expect(200)).body.status).toBe('OPEN');
  });
  it('requires the classroom and published version to belong to the same session teacher', async () => {
    const ownClass = await classroom();
    const foreignClass = await classroom(other);
    const ownVersion = await published();
    const foreignVersion = await published(other);
    const before = await prisma.activity.count();
    for (const [classroomId, versionId] of [
      [foreignClass, ownVersion.id],
      [ownClass, foreignVersion.id],
      [ownClass, randomUUID()],
    ]) {
      await http()
        .post(listPath(classroomId))
        .send({ title: 'Invalid binding', questionVersionId: versionId })
        .expect(404);
    }
    const draft = await http()
      .post('/api/questions')
      .send({ title: 'Unpublished draft', statement: 'Nenhuma publicação ainda.' })
      .expect(201);
    questions.push(draft.body.id);
    await http()
      .post(listPath(ownClass))
      .send({ title: 'Not a version UUID', questionVersionId: draft.body.id })
      .expect(404);
    expect(await prisma.activity.count()).toBe(before);
  });
  it('allows an older published version while the question editor has a new draft, and never switches to v2', async () => {
    const classroomId = await classroom();
    const first = await published();
    await http().post(`/api/questions/${first.questionId}/draft`).expect(200);
    const activity = await create(classroomId, first.id);
    await enroll(classroomId);
    await start(activity.id).expect(200);
    const before = (await http(student).get(detailPath(activity.id)).expect(200)).body;
    await http()
      .patch(`/api/questions/${first.questionId}`)
      .send({
        title: 'Revised question',
        statement: 'Enunciado revisado, sem alterar a atividade.',
        testCases: [{ visibility: 'PUBLIC', stdin: 'new', expectedOutput: 'changed' }],
      })
      .expect(200);
    await http().post(`/api/questions/${first.questionId}/publish`).expect(200);
    const second = (await http().get(`/api/questions/${first.questionId}/versions/2`).expect(200))
      .body;
    expect(second.id).not.toBe(first.id);
    expect((await http(student).get(detailPath(activity.id)).expect(200)).body).toEqual(before);
    expect(
      (await prisma.activity.findUniqueOrThrow({ where: { id: activity.id } })).questionVersionId,
    ).toBe(first.id);
  });
  it('loses all student access on revocation and restores only eligible activities on reactivation', async () => {
    const { classroomId, activity } = await setup(true);
    await start(activity.id).expect(200);
    await http(student).get(detailPath(activity.id)).expect(200);
    await http().delete(`/api/classrooms/${classroomId}/enrollments/${student.userId}`).expect(204);
    await http(student).get(detailPath(activity.id)).expect(404);
    await http(student).get(listPath(classroomId)).expect(404);
    await http().get(detailPath(activity.id)).expect(200);
    await enroll(classroomId);
    expect((await http(student).get(listPath(classroomId)).expect(200)).body.total).toBe(1);
    await http(student).get(detailPath(activity.id)).expect(200);
  });
  it('filters, paginates and counts within the authorized actor/status snapshot', async () => {
    const classroomId = await classroom();
    const version = await published();
    await enroll(classroomId);
    const marker = randomUUID();
    const created = [];
    for (let i = 0; i < 4; i++)
      created.push(await create(classroomId, version.id, { title: `Ação ${marker} ${i}` }));
    for (const activity of created.slice(1)) await start(activity.id).expect(200);
    await close(created[1].id).expect(200);
    const query = `?search=${encodeURIComponent('AÇÃO ' + marker)}&pageSize=1`;
    expect(
      (
        await http()
          .get(listPath(classroomId) + query)
          .expect(200)
      ).body.total,
    ).toBe(4);
    const seen = [];
    for (let page = 1; page <= 3; page++) {
      const response = (
        await http(student)
          .get(listPath(classroomId) + query + '&page=' + page)
          .expect(200)
      ).body;
      expect(response).toMatchObject({ total: 3, page, pageSize: 1 });
      expect(response.items).toHaveLength(1);
      seen.push(response.items[0].id);
      expect(JSON.stringify(response)).not.toContain(secret);
      expect(response.items[0].questionVersion).not.toHaveProperty('testCases');
    }
    expect(new Set(seen).size).toBe(3);
    expect(seen).not.toContain(created[0].id);
    expect(
      (
        await http(student)
          .get(listPath(classroomId) + '?status=DRAFT')
          .expect(200)
      ).body.total,
    ).toBe(0);
    expect(
      (
        await http(student)
          .get(listPath(classroomId) + '?status=OPEN')
          .expect(200)
      ).body.total,
    ).toBe(2);
    expect(
      (
        await http(student)
          .get(listPath(classroomId) + '?status=CLOSED')
          .expect(200)
      ).body.total,
    ).toBe(1);
    expect(
      (
        await http(student)
          .get(listPath(classroomId) + query + '&page=4')
          .expect(200)
      ).body.items,
    ).toEqual([]);
  });
  it('serializes repeated and racing lifecycle commands without reopening a closed activity', async () => {
    const { activity } = await setup();
    const opens = await Promise.all([start(activity.id), start(activity.id), start(activity.id)]);
    expect(opens.map((response) => response.status)).toEqual([200, 200, 200]);
    expect(opens[0].body).toEqual(opens[1].body);
    expect(opens[1].body).toEqual(opens[2].body);
    const race = await Promise.all([start(activity.id), close(activity.id), close(activity.id)]);
    expect([200, 409]).toContain(race[0].status);
    expect(race.slice(1).map((response) => response.status)).toEqual([200, 200]);
    expect(race[1].body).toEqual(race[2].body);
    expect((await http().get(detailPath(activity.id)).expect(200)).body.status).toBe('CLOSED');
    await start(activity.id).expect(409);
  });
  it('serializes close-before-open races into valid states without invented lifecycle dates', async () => {
    const { activity } = await setup();
    const [opened, closed] = await Promise.all([start(activity.id), close(activity.id)]);
    expect(opened.status).toBe(200);
    expect([200, 409]).toContain(closed.status);
    const stored = await prisma.activity.findUniqueOrThrow({ where: { id: activity.id } });
    expect(stored.openedAt).not.toBeNull();
    expect(stored.status).toBe(closed.status === 200 ? 'CLOSED' : 'OPEN');
    expect(stored.closedAt === null).toBe(closed.status !== 200);
  });
  it('rolls back creation failure without changing parent content or echoing raw errors', async () => {
    const classroomId = await classroom();
    const version = await published();
    const before = await prisma.activity.count();
    const parent = await prisma.classroom.findUniqueOrThrow({ where: { id: classroomId } });
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b09_reject_create() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'B09_PRIVATE_rollback'; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b09_create BEFORE INSERT ON "Activity" FOR EACH ROW EXECUTE FUNCTION b09_reject_create()`,
    );
    try {
      const result = await http()
        .post(listPath(classroomId))
        .send({ title: 'Rollback activity', questionVersionId: version.id })
        .expect(503);
      expect(result.body.message).toBe('Não foi possível acessar as atividades.');
      expect(JSON.stringify(result.body)).not.toContain('B09_PRIVATE');
      expect(await prisma.activity.count()).toBe(before);
      expect(await prisma.classroom.findUniqueOrThrow({ where: { id: classroomId } })).toEqual(
        parent,
      );
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER b09_create ON "Activity"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION b09_reject_create()`);
    }
  });
  it('rolls back failed opening without making the draft visible to an enrolled student', async () => {
    const { activity } = await setup(true);
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b09_reject_open() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."status" = 'OPEN' THEN RAISE EXCEPTION 'B09_PRIVATE_transition'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b09_open BEFORE UPDATE ON "Activity" FOR EACH ROW EXECUTE FUNCTION b09_reject_open()`,
    );
    try {
      await start(activity.id).expect(503);
      expect((await http().get(listPath(activity.classroom.id)).expect(200)).body.items[0]).toEqual(
        activity,
      );
      await http(student).get(detailPath(activity.id)).expect(404);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER b09_open ON "Activity"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION b09_reject_open()`);
    }
    await start(activity.id).expect(200);
  });
  it('enforces valid lifecycle dates and restrictive class/version references in PostgreSQL', async () => {
    const { activity, classroomId, version } = await setup();
    await expect(
      prisma.activity.update({ where: { id: activity.id }, data: { status: 'OPEN' } }),
    ).rejects.toBeDefined();
    await expect(
      prisma.activity.update({ where: { id: activity.id }, data: { openedAt: new Date() } }),
    ).rejects.toBeDefined();
    await expect(prisma.classroom.delete({ where: { id: classroomId } })).rejects.toMatchObject({
      code: 'P2003',
    });
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.questionVersionTestCase.deleteMany({ where: { questionVersionId: version.id } });
        await tx.questionVersion.delete({ where: { id: version.id } });
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
    const opened = (await start(activity.id).expect(200)).body;
    await expect(
      prisma.activity.update({
        where: { id: activity.id },
        data: { status: 'CLOSED', closedAt: new Date(Date.parse(opened.openedAt) - 1) },
      }),
    ).rejects.toBeDefined();
    expect((await http().get(detailPath(activity.id)).expect(200)).body.status).toBe('OPEN');
    expect(
      (await http().get(`/api/questions/${version.questionId}/versions/1`).expect(200)).body
        .testCases,
    ).toHaveLength(2);
  });
  it('retains status, fixed version and student projection across restart', async () => {
    const { activity } = await setup(true);
    await start(activity.id).expect(200);
    await close(activity.id).expect(200);
    const before = (await http(student).get(detailPath(activity.id)).expect(200)).body;
    await app.close();
    app = await open();
    prisma = app.get(PrismaService);
    expect((await http(student).get(detailPath(activity.id)).expect(200)).body).toEqual(before);
  });
  it('sanitizes actual database connection failures for all activity read/write paths', async () => {
    const url = new URL(testUrl);
    url.port = '1';
    const database = new PrismaService(new ConfigService({ DATABASE_URL: url.toString() }));
    const failed = await open(database);
    try {
      const client = sessionClient(failed, teacher);
      const id = randomUUID();
      for (const pending of [
        client.get(detailPath(id)),
        client.get(listPath(id)),
        client.post(detailPath(id) + '/open'),
        client.post(detailPath(id) + '/close'),
        client.post(listPath(id)).send({ title: 'Failure', questionVersionId: randomUUID() }),
      ]) {
        const result = await pending.expect(503);
        expect(result.body.message).toBe('Não foi possível acessar as atividades.');
        expect(JSON.stringify(result.body)).not.toContain('postgresql:');
      }
    } finally {
      await failed.close();
    }
  });
  it('adds activities without changing existing B08 question/classroom data during migration replay', async () => {
    const pool = new Pool({ connectionString: testUrl });
    const connection = await pool.connect();
    const userId = randomUUID(),
      classroomId = randomUUID(),
      questionId = randomUUID(),
      caseId = randomUUID();
    try {
      await connection.query('BEGIN');
      await connection.query('CREATE SCHEMA b09_migration_probe');
      await connection.query('SET LOCAL search_path TO b09_migration_probe');
      for (const name of [
        '20261107000200_users',
        '20261107000400_questions',
        '20261110000100_auth_sessions',
        '20261114000100_classrooms_enrollments',
        '20261114000200_question_versions',
        '20261119000100_test_case_visibility',
      ])
        await connection.query(await readFile(`prisma/migrations/${name}/migration.sql`, 'utf8'));
      await connection.query(
        `INSERT INTO "User" ("id","name","email","passwordHash","role","updatedAt") VALUES ($1,'Synthetic teacher','b09@example.test','synthetic','TEACHER',CURRENT_TIMESTAMP)`,
        [userId],
      );
      await connection.query(
        `INSERT INTO "Classroom" ("id","name","teacherId","updatedAt") VALUES ($1,'LP1 — ação',$2,CURRENT_TIMESTAMP)`,
        [classroomId, userId],
      );
      await connection.query(
        `INSERT INTO "Question" ("id","title","statement","authorId","updatedAt") VALUES ($1,'Enunciado preservado','Texto anterior preservado',$2,CURRENT_TIMESTAMP)`,
        [questionId, userId],
      );
      await connection.query(
        `INSERT INTO "QuestionTestCase" ("id","questionId","position","stdin","expectedOutput","visibility") VALUES ($1,$2,1,'ação 👩🏽‍💻','','HIDDEN')`,
        [caseId, questionId],
      );
      const tables = ['User', 'Classroom', 'Question', 'QuestionTestCase'];
      const before = [];
      for (const table of tables)
        before.push((await connection.query(`SELECT * FROM "${table}"`)).rows);
      await connection.query(
        await readFile('prisma/migrations/20261119000200_activities/migration.sql', 'utf8'),
      );
      for (const [index, table] of tables.entries())
        expect((await connection.query(`SELECT * FROM "${table}"`)).rows).toEqual(before[index]);
      expect((await connection.query(`SELECT * FROM "Activity"`)).rows).toEqual([]);
    } finally {
      await connection.query('ROLLBACK');
      connection.release();
      await pool.end();
    }
  });
});
