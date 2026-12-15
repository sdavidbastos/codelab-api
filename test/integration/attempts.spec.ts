import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import request from 'supertest';
import type { CreateAttemptDto } from '../../src/modules/attempts/attempt.dto.js';
import { AppModule } from '../../src/app.module.js';
import { ATTEMPT_QUOTA } from '../../src/modules/attempts/attempt-quota.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { PasswordService } from '../../src/modules/users/password.service.js';
import { Judge0Port } from '../../src/integrations/judge0/judge0.port.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { configureHttp } from '../../src/setup-http.js';
import { responseCookie, sessionClient, testPassword, type TestSession } from '../helpers/auth.js';
import { deleteQuestionFixtures } from '../helpers/questions.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
const testUrl = validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('B11 attempts/runs on disposable PostgreSQL with real sessions', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let teacher: TestSession, otherTeacher: TestSession, student: TestSession, peer: TestSession;
  const users: string[] = [],
    classrooms: string[] = [],
    questions: string[] = [];
  const emails = new Map<string, string>();
  const secret = 'B11_PRIVATE_ação_👩🏽‍💻';
  let engineCalls = 0;
  const path = (id: string) => `/api/activities/${id}/attempts`;
  const detail = (id: string) => `/api/attempts/${id}`;
  const http = (actor = student) => sessionClient(app, actor);
  const input = (): CreateAttemptDto => ({
    requestId: randomUUID(),
    sourceCode: '  # ação 👩🏽‍💻\nprint(input())\n',
  });
  async function open(database?: PrismaService) {
    const builder = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Judge0Port)
      .useValue({
        submit: async () => {
          engineCalls++;
          throw new Error('Unexpected executor call');
        },
        submitBatch: async () => {
          engineCalls++;
          throw new Error('Unexpected executor call');
        },
        poll: async () => {
          engineCalls++;
          throw new Error('Unexpected executor call');
        },
        pollBatch: async () => {
          engineCalls++;
          throw new Error('Unexpected executor call');
        },
      });
    // Registration rules only: the R1 quota itself is verified in the B12 suite.
    builder.overrideProvider(ATTEMPT_QUOTA).useValue({ cooldownMs: 0, inFlightMs: 0 });
    if (database)
      builder
        .overrideProvider(PrismaService)
        .useValue(database)
        .overrideProvider(AuthService)
        .useValue({
          resolve: async () => ({
            token: student.cookie.split('=')[1],
            tokenHash: 'f'.repeat(64),
            expiresAt: new Date(Date.now() + 60000),
            user: {
              id: student.userId,
              name: 'Synthetic student',
              email: emails.get(student.userId),
              role: 'STUDENT',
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
  async function setup(status: 'DRAFT' | 'OPEN' | 'CLOSED' = 'OPEN', enrolled = true) {
    const classroom = (
      await http(teacher)
        .post('/api/classrooms')
        .send({ name: `B11 ${randomUUID()}` })
        .expect(201)
    ).body;
    classrooms.push(classroom.id);
    const question = (
      await http(teacher)
        .post('/api/questions')
        .send({
          title: 'B11 immutable version',
          statement: 'Leia e imprima.',
          testCases: [
            {
              visibility: 'HIDDEN',
              stdin: secret,
              expectedOutput: secret + '_expected',
              explanation: secret + '_explanation',
            },
            { visibility: 'PUBLIC', stdin: 'ação\n', expectedOutput: 'ação\n' },
          ],
        })
        .expect(201)
    ).body;
    questions.push(question.id);
    await http(teacher).post(`/api/questions/${question.id}/publish`).expect(200);
    const version = (
      await http(teacher).get(`/api/questions/${question.id}/versions/1`).expect(200)
    ).body;
    const activity = (
      await http(teacher)
        .post(`/api/classrooms/${classroom.id}/activities`)
        .send({ title: 'B11 activity', questionVersionId: version.id })
        .expect(201)
    ).body;
    if (enrolled) await enroll(classroom.id);
    if (status !== 'DRAFT')
      await http(teacher).post(`/api/activities/${activity.id}/open`).expect(200);
    if (status === 'CLOSED')
      await http(teacher).post(`/api/activities/${activity.id}/close`).expect(200);
    return { classroom, question, version, activity };
  }
  const enroll = (id: string, actor = student) =>
    http(teacher)
      .post(`/api/classrooms/${id}/enrollments`)
      .send({ email: emails.get(actor.userId) })
      .expect(201);
  const accept = async (id: string, body = input(), actor = student) =>
    (await http(actor).post(path(id)).send(body).expect(201)).body;
  const stored = (id: string) =>
    prisma.attempt.findUniqueOrThrow({
      where: { id },
      include: { runs: { orderBy: { number: 'asc' }, include: { cases: true } } },
    });

  beforeAll(async () => {
    app = await open();
    prisma = app.get(PrismaService);
    const passwordHash = await app.get(PasswordService).hash(testPassword);
    async function account(role: 'TEACHER' | 'STUDENT'): Promise<TestSession> {
      const user = await prisma.user.create({
        data: {
          name: `Synthetic ${role}`,
          email: `${randomUUID()}@b11.example`,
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
    otherTeacher = await account('TEACHER');
    student = await account('STUDENT');
    peer = await account('STUDENT');
  });
  afterAll(async () => {
    if (prisma) {
      const scope = { activity: { classroomId: { in: classrooms } } };
      await prisma.caseResult.deleteMany({ where: { run: { attempt: scope } } });
      await prisma.evaluationRun.deleteMany({ where: { attempt: scope } });
      await prisma.attempt.deleteMany({ where: scope });
      await prisma.activity.deleteMany({ where: { classroomId: { in: classrooms } } });
      await deleteQuestionFixtures(prisma, questions);
      await prisma.enrollment.deleteMany({ where: { classroomId: { in: classrooms } } });
      await prisma.classroom.deleteMany({ where: { id: { in: classrooms } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
  });

  it('atomically reserves the immutable code/version, initial run and ALL public/hidden cases without calling Judge0', async () => {
    const { activity, version, classroom } = await setup();
    const body = input();
    const attempt = await accept(activity.id, body);
    const record = await stored(attempt.id);
    expect(record).toMatchObject({
      activityId: activity.id,
      classroomId: classroom.id,
      questionVersionId: version.id,
      studentId: student.userId,
      ...body,
    });
    const enrollment = await prisma.enrollment.findUniqueOrThrow({
      where: { classroomId_studentId: { classroomId: classroom.id, studentId: student.userId } },
    });
    expect(record.enrollmentId).toBe(enrollment.id);
    expect(record.runs).toHaveLength(1);
    const run = record.runs[0];
    expect(run).toMatchObject({ number: 1, questionVersionId: version.id });
    expect(run.cases).toHaveLength(2);
    const cases = await prisma.questionVersionTestCase.findMany({
      where: { questionVersionId: version.id },
    });
    expect(run.cases.map((item) => item.testCaseId).sort()).toEqual(
      cases.map((item) => item.id).sort(),
    );
    for (const item of run.cases)
      expect(item).toMatchObject({
        state: 'PREPARED',
        judgeToken: null,
        result: null,
        errorCode: null,
      });
    expect(attempt).toEqual({
      id: record.id,
      activityId: activity.id,
      questionVersionId: version.id,
      sourceCode: body.sourceCode,
      createdAt: record.createdAt.toISOString(),
      runs: [{ id: run.id, number: 1, createdAt: run.createdAt.toISOString() }],
      currentRun: { id: run.id, number: 1, createdAt: run.createdAt.toISOString() },
    });
    expect(engineCalls).toBe(0);
  });
  it('deduplicates concurrent identical requests including UUID case variants without new runs or changed timestamps', async () => {
    const { activity } = await setup();
    const body = input();
    const responses = await Promise.all([
      accept(activity.id, body),
      accept(activity.id, body),
      accept(activity.id, { ...body, requestId: body.requestId.toUpperCase() }),
    ]);
    expect(responses[0]).toEqual(responses[1]);
    expect(responses[1]).toEqual(responses[2]);
    const record = await stored(responses[0].id);
    expect(record.runs).toHaveLength(1);
    expect(record.runs[0].cases).toHaveLength(2);
    expect(await prisma.attempt.count({ where: { activityId: activity.id } })).toBe(1);
  });
  it('rejects request identity reuse with changed code and permits an explicit fresh attempt', async () => {
    const { activity } = await setup();
    const body = input();
    const first = await accept(activity.id, body);
    const before = await stored(first.id);
    await http()
      .post(path(activity.id))
      .send({ ...body, sourceCode: 'print(42)' })
      .expect(409);
    expect(await stored(first.id)).toEqual(before);
    const second = await accept(activity.id, {
      ...body,
      requestId: randomUUID(),
      sourceCode: 'print(42)',
    });
    expect(second.id).not.toBe(first.id);
    expect(second.currentRun.number).toBe(1);
  });
  it('scopes request IDs to each student/activity and denies reading an enrolled peer attempt', async () => {
    const { activity, classroom } = await setup();
    await enroll(classroom.id, peer);
    const body = input();
    const own = await accept(activity.id, body);
    const peerAttempt = await accept(activity.id, body, peer);
    expect(peerAttempt.id).not.toBe(own.id);
    await http(peer).get(detail(own.id)).expect(404);
    await http().get(detail(peerAttempt.id)).expect(404);
    await http(otherTeacher).get(detail(own.id)).expect(404);
    expect((await http(teacher).get(detail(own.id)).expect(200)).body).toEqual(own);
  });
  it('denies missing membership, unknown activity, draft acceptance and new closed acceptance without reserving anything', async () => {
    const before = await prisma.attempt.count();
    const absent = await setup('OPEN', false);
    await http().post(path(absent.activity.id)).send(input()).expect(404);
    const draft = await setup('DRAFT');
    await http().post(path(draft.activity.id)).send(input()).expect(404);
    const closed = await setup('CLOSED');
    await http().post(path(closed.activity.id)).send(input()).expect(409);
    await http().post(path(randomUUID())).send(input()).expect(404);
    expect(await prisma.attempt.count()).toBe(before);
  });
  it('allows a replay/read after closing without accepting a new attempt', async () => {
    const { activity } = await setup();
    const body = input();
    const attempt = await accept(activity.id, body);
    await http(teacher).post(`/api/activities/${activity.id}/close`).expect(200);
    expect(await accept(activity.id, body)).toEqual(attempt);
    expect((await http().get(detail(attempt.id)).expect(200)).body).toEqual(attempt);
    await http().post(path(activity.id)).send(input()).expect(409);
  });
  it('rechecks enrollment for new writes, idempotent replays and reads, preserving history through revocation/reactivation', async () => {
    const { activity, classroom } = await setup();
    const body = input();
    const attempt = await accept(activity.id, body);
    const before = await stored(attempt.id);
    await http(teacher)
      .delete(`/api/classrooms/${classroom.id}/enrollments/${student.userId}`)
      .expect(204);
    await http().get(detail(attempt.id)).expect(404);
    await http().post(path(activity.id)).send(body).expect(404);
    await http().post(path(activity.id)).send(input()).expect(404);
    await http(teacher).get(detail(attempt.id)).expect(200);
    expect(await stored(attempt.id)).toEqual(before);
    await enroll(classroom.id);
    expect((await http().get(detail(attempt.id)).expect(200)).body).toEqual(attempt);
    expect(await accept(activity.id, body)).toEqual(attempt);
  });
  it('keeps the accepted snapshot and battery when the author publishes another version', async () => {
    const { activity, question, version } = await setup();
    const attempt = await accept(activity.id);
    const before = await stored(attempt.id);
    await http(teacher).post(`/api/questions/${question.id}/draft`).expect(200);
    await http(teacher)
      .patch(`/api/questions/${question.id}`)
      .send({
        title: 'New revision',
        testCases: [{ visibility: 'PUBLIC', stdin: 'new', expectedOutput: 'new' }],
      })
      .expect(200);
    await http(teacher).post(`/api/questions/${question.id}/publish`).expect(200);
    expect(await stored(attempt.id)).toEqual(before);
    expect((await accept(activity.id)).questionVersionId).toBe(version.id);
    expect((await http().get(detail(attempt.id)).expect(200)).body).toEqual(attempt);
  });
  it('never selects private results/tokens even when a program prints hidden input in every diagnostic field', async () => {
    const { activity } = await setup();
    const attempt = await accept(activity.id);
    const record = await stored(attempt.id);
    const tokens: string[] = [];
    for (const item of record.runs[0].cases) {
      const token = randomUUID();
      tokens.push(token);
      await prisma.caseResult.update({ where: { id: item.id }, data: { state: 'DISPATCHING' } });
      await prisma.caseResult.update({
        where: { id: item.id },
        data: { state: 'QUEUED', judgeToken: token },
      });
      await prisma.caseResult.update({
        where: { id: item.id },
        data: {
          state: 'COMPLETED',
          judgeToken: token,
          result: {
            status: { id: 3, description: 'Accepted' },
            stdout: secret,
            stderr: secret,
            compileOutput: secret,
          },
        },
      });
    }
    for (const actor of [student, teacher]) {
      const response = (await http(actor).get(detail(attempt.id)).expect(200)).body;
      expect(response).toEqual(attempt);
      const serialized = JSON.stringify(response);
      for (const value of [
        secret,
        ...tokens,
        ...record.runs[0].cases.map((item) => item.testCaseId),
      ])
        expect(serialized).not.toContain(value);
      for (const field of [
        'judgeToken',
        'testCases',
        'stdout',
        'stderr',
        'compileOutput',
        'expectedOutput',
        'result',
        'cases',
        'percentage',
      ])
        expect(response).not.toHaveProperty(field);
    }
  });
  it('supports numbered runs and identifies the latest while retaining previous results (persistence fixture only)', async () => {
    const { activity, version } = await setup();
    const attempt = await accept(activity.id);
    const before = await stored(attempt.id);
    const second = await prisma.evaluationRun.create({
      data: {
        attemptId: attempt.id,
        questionVersionId: version.id,
        number: 2,
        cases: { create: before.runs[0].cases.map((item) => ({ testCaseId: item.testCaseId })) },
      },
    });
    const response = (await http().get(detail(attempt.id)).expect(200)).body;
    expect(response.currentRun.id).toBe(second.id);
    expect(response.runs.map((item: { number: number }) => item.number)).toEqual([1, 2]);
    expect((await stored(attempt.id)).runs[0]).toEqual(before.runs[0]);
  });
  it('enforces unique case/run/token, positive run numbers, technical state shape and immutable identities in PostgreSQL', async () => {
    const { activity, version } = await setup();
    const attempt = await accept(activity.id);
    const record = await stored(attempt.id);
    const run = record.runs[0];
    const item = run.cases[0];
    await expect(
      prisma.evaluationRun.create({
        data: { attemptId: attempt.id, questionVersionId: version.id, number: 1 },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.evaluationRun.create({
        data: { attemptId: attempt.id, questionVersionId: version.id, number: 0 },
      }),
    ).rejects.toBeDefined();
    await expect(
      prisma.caseResult.create({
        data: { runId: run.id, questionVersionId: version.id, testCaseId: item.testCaseId },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.attempt.update({ where: { id: attempt.id }, data: { sourceCode: 'print(999)' } }),
    ).rejects.toBeDefined();
    await expect(
      prisma.evaluationRun.update({ where: { id: run.id }, data: { number: 3 } }),
    ).rejects.toBeDefined();
    await expect(
      prisma.caseResult.update({
        where: { id: item.id },
        data: { testCaseId: run.cases[1].testCaseId },
      }),
    ).rejects.toBeDefined();
    await expect(
      prisma.caseResult.update({ where: { id: item.id }, data: { state: 'COMPLETED' } }),
    ).rejects.toBeDefined();
    await expect(
      prisma.caseResult.update({ where: { id: item.id }, data: { judgeToken: randomUUID() } }),
    ).rejects.toBeDefined();
    const token = randomUUID();
    await prisma.caseResult.update({ where: { id: item.id }, data: { state: 'DISPATCHING' } });
    await prisma.caseResult.update({
      where: { id: run.cases[1].id },
      data: { state: 'DISPATCHING' },
    });
    await prisma.caseResult.update({
      where: { id: item.id },
      data: { state: 'QUEUED', judgeToken: token },
    });
    await expect(
      prisma.caseResult.update({
        where: { id: run.cases[1].id },
        data: { state: 'QUEUED', judgeToken: token },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.caseResult.update({ where: { id: item.id }, data: { judgeToken: randomUUID() } }),
    ).rejects.toBeDefined();
    await prisma.caseResult.update({
      where: { id: item.id },
      data: { state: 'COMPLETED', result: { status: { id: 3 } } },
    });
    await expect(
      prisma.caseResult.update({
        where: { id: item.id },
        data: { state: 'RUNNING', result: undefined },
      }),
    ).rejects.toBeDefined();
    await expect(
      prisma.caseResult.update({ where: { id: item.id }, data: { result: { status: { id: 4 } } } }),
    ).rejects.toBeDefined();
    const terminal = await prisma.caseResult.findUniqueOrThrow({ where: { id: item.id } });
    expect(terminal).toMatchObject({
      state: 'COMPLETED',
      judgeToken: token,
      result: { status: { id: 3 } },
    });
  });
  it('rejects cross-version cases/runs and mismatched enrollment/activity references through composite foreign keys', async () => {
    const first = await setup();
    const second = await setup();
    const attempt = await accept(first.activity.id);
    const record = await stored(attempt.id);
    const secondCase = await prisma.questionVersionTestCase.findFirstOrThrow({
      where: { questionVersionId: second.version.id },
    });
    await expect(
      prisma.caseResult.create({
        data: {
          runId: record.runs[0].id,
          questionVersionId: first.version.id,
          testCaseId: secondCase.id,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      prisma.evaluationRun.create({
        data: { attemptId: attempt.id, questionVersionId: second.version.id, number: 2 },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      prisma.attempt.create({
        data: {
          ...input(),
          activityId: first.activity.id,
          classroomId: second.classroom.id,
          questionVersionId: first.version.id,
          studentId: student.userId,
          enrollmentId: record.enrollmentId,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      prisma.attempt.create({
        data: {
          ...input(),
          activityId: first.activity.id,
          classroomId: first.classroom.id,
          questionVersionId: first.version.id,
          studentId: peer.userId,
          enrollmentId: record.enrollmentId,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });
  it('protects referenced activity/enrollment/version/cases from deletion', async () => {
    const { activity, classroom, version } = await setup();
    const attempt = await accept(activity.id);
    const record = await stored(attempt.id);
    await expect(prisma.activity.delete({ where: { id: activity.id } })).rejects.toMatchObject({
      code: 'P2003',
    });
    await expect(
      prisma.enrollment.delete({ where: { id: record.enrollmentId } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      prisma.questionVersionTestCase.delete({ where: { id: record.runs[0].cases[0].testCaseId } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      prisma.questionVersion.delete({ where: { id: version.id } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(prisma.classroom.delete({ where: { id: classroom.id } })).rejects.toMatchObject({
      code: 'P2003',
    });
  });
  it('rolls back the entire acceptance when insertion of a reserved case fails and sanitizes the error', async () => {
    const { activity } = await setup();
    const body = input();
    const before = [
      await prisma.attempt.count(),
      await prisma.evaluationRun.count(),
      await prisma.caseResult.count(),
    ];
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b11_reject_case() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'B11_PRIVATE_rollback'; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b11_case_failure BEFORE INSERT ON "CaseResult" FOR EACH ROW EXECUTE FUNCTION b11_reject_case()`,
    );
    try {
      const result = await http().post(path(activity.id)).send(body).expect(503);
      expect(result.body.message).toBe('Não foi possível acessar as tentativas.');
      expect(JSON.stringify(result.body)).not.toContain('B11_PRIVATE');
      expect([
        await prisma.attempt.count(),
        await prisma.evaluationRun.count(),
        await prisma.caseResult.count(),
      ]).toEqual(before);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER b11_case_failure ON "CaseResult"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION b11_reject_case()`);
    }
    await accept(activity.id, body);
  });
  it('serializes closing versus acceptance: accepted before closing, or no attempt created', async () => {
    const { activity } = await setup();
    const [accepted, closed] = await Promise.all([
      http().post(path(activity.id)).send(input()),
      http(teacher).post(`/api/activities/${activity.id}/close`),
    ]);
    expect(closed.status).toBe(200);
    expect([201, 409]).toContain(accepted.status);
    expect(await prisma.attempt.count({ where: { activityId: activity.id } })).toBe(
      accepted.status === 201 ? 1 : 0,
    );
    await http().post(path(activity.id)).send(input()).expect(409);
  });
  it('serializes revocation versus acceptance and never creates an attempt after revocation commits', async () => {
    const { activity, classroom } = await setup();
    const [accepted, revoked] = await Promise.all([
      http().post(path(activity.id)).send(input()),
      http(teacher).delete(`/api/classrooms/${classroom.id}/enrollments/${student.userId}`),
    ]);
    expect(revoked.status).toBe(204);
    expect([201, 404]).toContain(accepted.status);
    expect(await prisma.attempt.count({ where: { activityId: activity.id } })).toBe(
      accepted.status === 201 ? 1 : 0,
    );
    await http().post(path(activity.id)).send(input()).expect(404);
    if (accepted.status === 201) await http().get(detail(accepted.body.id)).expect(404);
  });
  it('rejects unpaired UTF-16 before touching the database and preserves valid code without normalization', async () => {
    const { activity } = await setup();
    const body = { ...input(), sourceCode: 'print("\ud800")' };
    await http().post(path(activity.id)).send(body).expect(400);
    await http()
      .post(path(activity.id))
      .send({ ...input(), sourceCode: '👩'.repeat(10001) })
      .expect(400);
    expect(
      (await accept(activity.id, { ...input(), sourceCode: '#' + '👩'.repeat(9999) + '\n' }))
        .sourceCode.length,
    ).toBe(20000);
    const exact = { ...input(), sourceCode: '# e\u0301 é\r\nprint("👩🏽‍💻")\r\n' };
    expect((await accept(activity.id, exact)).sourceCode).toBe(exact.sourceCode);
  });
  it('retains code and reservations after restarting NestJS and never dispatches on a read', async () => {
    const { activity } = await setup();
    const attempt = await accept(activity.id);
    const before = await stored(attempt.id);
    await app.close();
    app = await open();
    prisma = app.get(PrismaService);
    expect((await http().get(detail(attempt.id)).expect(200)).body).toEqual(attempt);
    expect(await stored(attempt.id)).toEqual(before);
    expect(engineCalls).toBe(0);
  });
  it('sanitizes actual database connection errors on both read and acceptance', async () => {
    const url = new URL(testUrl);
    url.port = '1';
    const database = new PrismaService(new ConfigService({ DATABASE_URL: url.toString() }));
    const failed = await open(database);
    try {
      const client = sessionClient(failed, student);
      for (const pending of [
        client.get(detail(randomUUID())),
        client.post(path(randomUUID())).send(input()),
      ]) {
        const result = await pending.expect(503);
        expect(result.body.message).toBe('Não foi possível acessar as tentativas.');
        expect(JSON.stringify(result.body)).not.toContain('postgresql:');
      }
    } finally {
      await failed.close();
    }
  });
  it('replays the additive migration over existing B09 data without modifying it', async () => {
    const pool = new Pool({ connectionString: testUrl });
    const connection = await pool.connect();
    try {
      await connection.query('BEGIN');
      await connection.query('CREATE SCHEMA b11_migration_probe');
      await connection.query('SET LOCAL search_path TO b11_migration_probe');
      const migrations = [
        '20261107000200_users',
        '20261107000400_questions',
        '20261110000100_auth_sessions',
        '20261114000100_classrooms_enrollments',
        '20261114000200_question_versions',
        '20261119000100_test_case_visibility',
        '20261119000200_activities',
      ];
      for (const name of migrations)
        await connection.query(await readFile(`prisma/migrations/${name}/migration.sql`, 'utf8'));
      const userId = randomUUID(),
        classroomId = randomUUID(),
        questionId = randomUUID(),
        versionId = randomUUID(),
        activityId = randomUUID();
      await connection.query(
        `INSERT INTO "User" ("id","name","email","passwordHash","role","updatedAt") VALUES ($1,'Synthetic teacher','b11@example.test','synthetic','TEACHER',CURRENT_TIMESTAMP)`,
        [userId],
      );
      await connection.query(
        `INSERT INTO "Classroom" ("id","name","teacherId","updatedAt") VALUES ($1,'LP1 — ação',$2,CURRENT_TIMESTAMP)`,
        [classroomId, userId],
      );
      await connection.query(
        `INSERT INTO "Question" ("id","title","statement","authorId","updatedAt") VALUES ($1,'Preserved title','Preserved content',$2,CURRENT_TIMESTAMP)`,
        [questionId, userId],
      );
      await connection.query(
        `INSERT INTO "QuestionVersion" ("id","questionId","number","title","statement","learningObjective","inputDescription","outputDescription","constraints","starterCode","language","cpuTimeLimitSeconds","wallTimeLimitSeconds","memoryLimitKb","publishedAt") VALUES ($1,$2,1,'Snapshot','Original','','','','','','python3',2,5,128000,CURRENT_TIMESTAMP)`,
        [versionId, questionId],
      );
      await connection.query(
        `INSERT INTO "Activity" ("id","classroomId","questionVersionId","title","updatedAt") VALUES ($1,$2,$3,'Preserved activity',CURRENT_TIMESTAMP)`,
        [activityId, classroomId, versionId],
      );
      const tables = ['User', 'Classroom', 'Question', 'QuestionVersion', 'Activity'];
      const before = [];
      for (const table of tables)
        before.push((await connection.query(`SELECT * FROM "${table}"`)).rows);
      await connection.query(
        await readFile('prisma/migrations/20261202000100_attempts_runs/migration.sql', 'utf8'),
      );
      for (const [index, table] of tables.entries())
        expect((await connection.query(`SELECT * FROM "${table}"`)).rows).toEqual(before[index]);
      for (const table of ['Attempt', 'EvaluationRun', 'CaseResult'])
        expect((await connection.query(`SELECT * FROM "${table}"`)).rows).toEqual([]);
    } finally {
      await connection.query('ROLLBACK');
      connection.release();
      await pool.end();
    }
  });
});
