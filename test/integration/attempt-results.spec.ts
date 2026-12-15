import 'reflect-metadata';
import { ServiceUnavailableException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { ATTEMPT_QUOTA } from '../../src/modules/attempts/attempt-quota.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { PasswordService } from '../../src/modules/users/password.service.js';
import { Judge0HttpAdapter } from '../../src/integrations/judge0/judge0-http.adapter.js';
import { sampleResult, startJudge0Stub } from '../helpers/judge0-stub.js';
import { Judge0Port } from '../../src/integrations/judge0/judge0.port.js';
import { AttemptResultsService } from '../../src/modules/attempts/attempt-results.service.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { configureHttp } from '../../src/setup-http.js';
import { responseCookie, sessionClient, testPassword, type TestSession } from '../helpers/auth.js';
import { deleteQuestionFixtures } from '../helpers/questions.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
const testUrl = validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('B13 consolidated results/history/teacher indicators with disposable PostgreSQL and real sessions', () => {
  let app: INestApplication, prisma: PrismaService;
  let teacher: TestSession,
    other: TestSession,
    student: TestSession,
    peer: TestSession,
    third: TestSession,
    absent: TestSession;
  const users: string[] = [],
    classrooms: string[] = [],
    questions: string[] = [];
  const emails = new Map<string, string>();
  let engineCalls = 0;
  const secret = 'B13_PRIVATE_ação_👩🏽‍💻';
  const http = (actor = student) => sessionClient(app, actor);
  const results = (id: string) => `/api/attempts/${id}/results`;
  const history = (id: string) => `/api/activities/${id}/attempts`;
  const progress = (id: string) => `/api/activities/${id}/progress`;
  const teacherHistory = (id: string) => `/api/classrooms/${id}/attempts`;
  const requestBody = () => ({
    requestId: randomUUID(),
    sourceCode: '# ação 👩🏽‍💻\nprint(input())\n',
  });
  async function open(adapter?: Judge0Port) {
    const forbid = async () => {
      engineCalls++;
      throw new Error('B13 read attempted engine HTTP');
    };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Judge0Port)
      .useValue(
        adapter ?? {
          version: forbid,
          pythonLanguageId: forbid,
          submit: forbid,
          submitBatch: forbid,
          poll: forbid,
          pollBatch: forbid,
        },
      )
      // Consolidation only: the R1 quota itself is verified in the B12 suite.
      .overrideProvider(ATTEMPT_QUOTA)
      .useValue({ cooldownMs: 0, inFlightMs: 0 })
      .compile();
    const instance = module.createNestApplication({ logger: false });
    configureHttp(instance);
    await instance.init();
    return instance;
  }
  async function setup(actors: TestSession[] = [student], draft = false) {
    const classroom = (
      await http(teacher)
        .post('/api/classrooms')
        .send({ name: `B13 ${randomUUID()}` })
        .expect(201)
    ).body;
    classrooms.push(classroom.id);
    const question = (
      await http(teacher)
        .post('/api/questions')
        .send({
          title: 'B13 snapshot',
          statement: 'Leia e imprima.',
          testCases: [
            {
              visibility: 'HIDDEN',
              stdin: secret,
              expectedOutput: secret + '_expected',
              explanation: secret + '_explanation',
            },
            {
              visibility: 'PUBLIC',
              stdin: '2\n',
              expectedOutput: '2\n',
              explanation: 'Exemplo público.',
            },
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
        .send({ title: 'B13 activity', questionVersionId: version.id })
        .expect(201)
    ).body;
    for (const actor of actors)
      await http(teacher)
        .post(`/api/classrooms/${classroom.id}/enrollments`)
        .send({ email: emails.get(actor.userId) })
        .expect(201);
    if (!draft) await http(teacher).post(`/api/activities/${activity.id}/open`).expect(200);
    return { classroom, question, version, activity };
  }
  const submit = async (id: string, actor = student) =>
    (await http(actor).post(history(id)).send(requestBody()).expect(201)).body;
  const run = async (id: string) =>
    await prisma.evaluationRun.findFirstOrThrow({
      where: { attemptId: id },
      orderBy: { number: 'desc' },
      include: {
        cases: { include: { testCase: { select: { position: true, visibility: true } } } },
      },
    });
  async function seed(
    attemptId: string,
    statuses: readonly (number | 'ERROR' | 'QUEUED' | 'PREPARED' | 'DISPATCH_UNCERTAIN')[],
  ) {
    const stored = await run(attemptId);
    const cases = stored.cases.toSorted((a, b) => a.testCase.position - b.testCase.position);
    for (const [index, item] of cases.entries()) {
      const status = statuses[index] ?? 3;
      if (status === 'PREPARED') continue;
      await prisma.caseResult.update({ where: { id: item.id }, data: { state: 'DISPATCHING' } });
      if (status === 'ERROR' || status === 'DISPATCH_UNCERTAIN') {
        await prisma.caseResult.update({
          where: { id: item.id },
          data: { state: status, errorCode: 'SYNTHETIC' },
        });
        continue;
      }
      await prisma.caseResult.update({
        where: { id: item.id },
        data: { state: 'QUEUED', judgeToken: randomUUID() },
      });
      if (status === 'QUEUED') continue;
      const text = item.testCase.visibility === 'HIDDEN' ? secret : '2\n';
      await prisma.caseResult.update({
        where: { id: item.id },
        data: {
          state: 'COMPLETED',
          result: {
            status: { id: status, description: secret },
            stdout: text,
            stderr: text,
            compileOutput: text,
            time: '0.01',
            memory: 1024,
            outputTruncated: false,
            unknown: secret,
          },
        },
      });
    }
    return stored;
  }
  beforeAll(async () => {
    app = await open();
    prisma = app.get(PrismaService);
    const passwordHash = await app.get(PasswordService).hash(testPassword);
    async function account(role: 'TEACHER' | 'STUDENT'): Promise<TestSession> {
      const user = await prisma.user.create({
        data: {
          name: `Synthetic ${role} ${users.length}`,
          email: `${randomUUID()}@b13.example`,
          role,
          passwordHash,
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
    peer = await account('STUDENT');
    third = await account('STUDENT');
    absent = await account('STUDENT');
  });
  afterAll(async () => {
    if (prisma) {
      const scope = { activity: { classroomId: { in: classrooms } } };
      await prisma.evaluationRunTransport.deleteMany({ where: { run: { attempt: scope } } });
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
  it('consolidates every expected case and reveals only public feedback to the owner, with aggregate p/n', async () => {
    const { activity } = await setup();
    const attempt = await submit(activity.id);
    await seed(attempt.id, [4, 3]);
    const response = (await http().get(results(attempt.id)).expect(200)).body;
    expect(response.summary).toEqual({
      state: 'COMPLETE',
      category: 'WRONG_ANSWER',
      counts: { expected: 2, accepted: 1, failed: 1, pending: 0, operational: 0 },
      percentage: 50,
      allAccepted: false,
    });
    expect(response.attempt.sourceCode).toBe(attempt.sourceCode);
    expect(response.cases).toHaveLength(1);
    expect(response.cases[0]).toMatchObject({
      position: 1,
      visibility: 'PUBLIC',
      stdin: '2\n',
      stdout: '2\n',
      statusId: 3,
      category: 'ACCEPTED',
    });
    expect(JSON.stringify(response)).not.toContain(secret);
    const stored = await run(attempt.id);
    for (const item of stored.cases)
      expect(JSON.stringify(response)).not.toContain(item.judgeToken);
    expect(engineCalls).toBe(0);
  });
  it('allows the responsible author to review private cases without returning tokens or arbitrary engine JSON', async () => {
    const { activity } = await setup();
    const attempt = await submit(activity.id);
    await seed(attempt.id, [3, 3]);
    const response = (await http(teacher).get(results(attempt.id)).expect(200)).body;
    expect(response.summary).toMatchObject({ percentage: 100, allAccepted: true });
    expect(response.cases).toHaveLength(2);
    expect(response.cases[0]).toMatchObject({
      visibility: 'HIDDEN',
      stdin: secret,
      stdout: secret,
    });
    for (const item of response.cases) {
      expect(item).not.toHaveProperty('judgeToken');
      expect(item).not.toHaveProperty('unknown');
      expect(item).not.toHaveProperty('status');
    }
  });
  it('requires BOTH classroom responsibility and exercise authorship for private feedback', async () => {
    const { activity, question } = await setup();
    const attempt = await submit(activity.id);
    await seed(attempt.id, [3, 3]);
    await prisma.question.update({ where: { id: question.id }, data: { authorId: other.userId } });
    const response = (await http(teacher).get(results(attempt.id)).expect(200)).body;
    expect(response.cases).toHaveLength(1);
    expect(JSON.stringify(response)).not.toContain(secret);
    await http(other).get(results(attempt.id)).expect(404);
  });
  it('blocks enrolled peers, other teachers and revoked owners from current/historical results and history', async () => {
    const { activity, classroom } = await setup([student, peer]);
    const attempt = await submit(activity.id);
    for (const actor of [peer, other]) {
      await http(actor).get(results(attempt.id)).expect(404);
      await http(actor).get(`/api/attempts/${attempt.id}/runs/1/results`).expect(404);
    }
    await http(teacher)
      .delete(`/api/classrooms/${classroom.id}/enrollments/${student.userId}`)
      .expect(204);
    await http().get(results(attempt.id)).expect(404);
    await http().get(history(activity.id)).expect(404);
    await http(teacher).get(results(attempt.id)).expect(200);
    await http(teacher)
      .post(`/api/classrooms/${classroom.id}/enrollments`)
      .send({ email: emails.get(student.userId) })
      .expect(201);
    await http().get(results(attempt.id)).expect(200);
  });
  it.each(['ERROR', 'DISPATCH_UNCERTAIN', 'QUEUED', 'PREPARED'] as const)(
    'never assigns final percentage while a case is %s',
    async (state) => {
      const { activity } = await setup();
      const attempt = await submit(activity.id);
      await seed(attempt.id, [3, state]);
      const response = (await http().get(results(attempt.id)).expect(200)).body;
      expect(response.summary.percentage).toBeNull();
      expect(response.summary.allAccepted).toBeNull();
      expect(response.summary.counts.expected).toBe(2);
      expect(response.summary.category).toBe(
        state === 'QUEUED' ? 'PROCESSING' : state === 'PREPARED' ? 'NOT_DISPATCHED' : 'OPERATIONAL',
      );
    },
  );
  it.each([13, 99])(
    'keeps persisted unknown terminal verdict %i operational, even when B12 technical states are completed',
    async (status) => {
      const { activity } = await setup();
      const attempt = await submit(activity.id);
      await seed(attempt.id, [3, status]);
      expect((await http().get(results(attempt.id)).expect(200)).body.summary).toMatchObject({
        category: 'OPERATIONAL',
        percentage: null,
      });
    },
  );
  it('retains missing reservations in the expected denominator and derives stale dispatch as operational without a write', async () => {
    const { activity } = await setup();
    const attempt = await submit(activity.id);
    const stored = await run(attempt.id);
    await prisma.caseResult.delete({ where: { id: stored.cases[0].id } });
    const response = (await http().get(results(attempt.id)).expect(200)).body;
    expect(response.summary).toMatchObject({
      category: 'OPERATIONAL',
      percentage: null,
      counts: { expected: 2, operational: 1, pending: 1 },
    });
    const next = await submit(activity.id);
    await prisma.caseResult.updateMany({
      where: { runId: next.currentRun.id },
      data: { state: 'DISPATCHING' },
    });
    await prisma.$executeRaw`UPDATE "CaseResult" SET "updatedAt" = CURRENT_TIMESTAMP - INTERVAL '31 seconds' WHERE "runId" = ${next.currentRun.id}::uuid`;
    expect((await http().get(results(next.id)).expect(200)).body.summary.category).toBe(
      'OPERATIONAL',
    );
    expect((await run(next.id)).cases.every((item) => item.state === 'DISPATCHING')).toBe(true);
  });
  it('uses the latest run by default and preserves explicit historical run results during a pending reevaluation fixture', async () => {
    const { activity, version } = await setup();
    const attempt = await submit(activity.id);
    const before = await seed(attempt.id, [3, 3]);
    await prisma.evaluationRun.create({
      data: {
        attemptId: attempt.id,
        questionVersionId: version.id,
        number: 2,
        cases: { create: before.cases.map((item) => ({ testCaseId: item.testCaseId })) },
      },
    });
    expect((await http().get(results(attempt.id)).expect(200)).body).toMatchObject({
      run: { number: 2 },
      summary: { category: 'NOT_DISPATCHED', percentage: null },
    });
    expect(
      (await http().get(`/api/attempts/${attempt.id}/runs/1/results`).expect(200)).body,
    ).toMatchObject({ run: { number: 1 }, summary: { percentage: 100 } });
    await http().get(`/api/attempts/${attempt.id}/runs/3/results`).expect(404);
  });
  it('paginates own history newest first, identifies latest globally and never substitutes the best', async () => {
    const { activity } = await setup();
    const first = await submit(activity.id);
    await seed(first.id, [3, 3]);
    const second = await submit(activity.id);
    await seed(second.id, [4, 4]);
    const thirdAttempt = await submit(activity.id);
    const before = await prisma.attempt.count({ where: { activityId: activity.id } });
    for (const [page, id] of [thirdAttempt.id, second.id, first.id].entries()) {
      const response = (
        await http()
          .get(history(activity.id) + `?page=${page + 1}&pageSize=1`)
          .expect(200)
      ).body;
      expect(response).toMatchObject({
        total: 3,
        page: page + 1,
        pageSize: 1,
        latestAttemptId: thirdAttempt.id,
      });
      expect(response.items[0].id).toBe(id);
      expect(response.items[0]).not.toHaveProperty('sourceCode');
      expect(JSON.stringify(response)).not.toContain(secret);
    }
    expect(
      (
        await http()
          .get(history(activity.id) + '?page=4&pageSize=1')
          .expect(200)
      ).body.items,
    ).toEqual([]);
    expect(await prisma.attempt.count({ where: { activityId: activity.id } })).toBe(before);
    expect(engineCalls).toBe(0);
  });
  it('filters/counts teacher history by own classroom, activity, student and attempt, including revoked history', async () => {
    const first = await setup([student, peer]);
    const second = await setup();
    const a = await submit(first.activity.id);
    const b = await submit(first.activity.id, peer);
    await submit(second.activity.id);
    await seed(a.id, [4, 3]);
    expect(
      (
        await http(teacher)
          .get(teacherHistory(first.classroom.id) + '?pageSize=1')
          .expect(200)
      ).body.total,
    ).toBe(2);
    const selected = (
      await http(teacher)
        .get(
          teacherHistory(first.classroom.id) +
            `?studentId=${student.userId}&activityId=${first.activity.id}&attemptId=${a.id}`,
        )
        .expect(200)
    ).body;
    expect(selected.total).toBe(1);
    expect(selected.items[0]).toMatchObject({ id: a.id, summary: { percentage: 50 } });
    expect(JSON.stringify(selected)).not.toContain(secret);
    expect(
      (
        await http(teacher)
          .get(
            teacherHistory(first.classroom.id) + `?attemptId=${b.id}&studentId=${student.userId}`,
          )
          .expect(200)
      ).body.total,
    ).toBe(0);
    expect(
      (
        await http(teacher)
          .get(teacherHistory(first.classroom.id) + `?activityId=${second.activity.id}`)
          .expect(200)
      ).body.total,
    ).toBe(0);
    await http(other).get(teacherHistory(first.classroom.id)).expect(404);
    await http(teacher)
      .delete(`/api/classrooms/${first.classroom.id}/enrollments/${student.userId}`)
      .expect(204);
    expect(
      (await http(teacher).get(teacherHistory(first.classroom.id)).expect(200)).body.total,
    ).toBe(2);
  });
  it('reports current active universe, latest eligible attempts and T05 denominators independently of pagination/category filters', async () => {
    const { activity } = await setup([student, peer, third, absent]);
    const a = await submit(activity.id);
    await seed(a.id, [3, 3]);
    const b = await submit(activity.id, peer);
    await seed(b.id, [3, 'QUEUED']);
    const c = await submit(activity.id, third);
    await seed(c.id, [3, 'ERROR']);
    const response = (
      await http(teacher)
        .get(progress(activity.id) + '?pageSize=1&category=NO_SUBMISSION')
        .expect(200)
    ).body;
    expect(response.universe).toMatchObject({
      rule: 'ACTIVE_ENROLLMENTS_AT_OBSERVATION',
      size: 4,
      studentId: null,
    });
    expect(response.indicators.counts).toEqual({
      eligible: 4,
      submitted: 3,
      noSubmission: 1,
      notDispatched: 0,
      complete: 1,
      pending: 1,
      operational: 1,
      allAccepted: 1,
    });
    expect(response.indicators.participation).toEqual({
      numerator: 3,
      denominator: 4,
      percentage: 75,
    });
    expect(response.indicators.approvalAmongEvaluated).toEqual({
      numerator: 1,
      denominator: 1,
      percentage: 100,
    });
    expect(response.indicators.approvalAmongParticipants).toEqual({
      numerator: 1,
      denominator: 3,
      percentage: 33.33,
    });
    expect(response.total).toBe(1);
    expect(response.items[0]).toMatchObject({
      student: { id: absent.userId },
      latestAttempt: null,
      attemptCount: 0,
      category: 'NO_SUBMISSION',
    });
    expect(JSON.stringify(response)).not.toContain(secret);
    const scoped = (
      await http(teacher)
        .get(progress(activity.id) + `?studentId=${third.userId}`)
        .expect(200)
    ).body;
    expect(scoped.universe.size).toBe(1);
    expect(scoped.indicators.counts.operational).toBe(1);
    await http().get(progress(activity.id)).expect(403);
    await http(other).get(progress(activity.id)).expect(404);
  });
  it('uses a newer incomplete attempt instead of an older success, and a newer pending run instead of prior complete results', async () => {
    const { activity } = await setup();
    const first = await submit(activity.id);
    await seed(first.id, [3, 3]);
    const next = await submit(activity.id);
    await seed(next.id, [3, 'ERROR']);
    const response = (await http(teacher).get(progress(activity.id)).expect(200)).body;
    expect(response.items[0]).toMatchObject({
      attemptCount: 2,
      latestAttempt: { id: next.id, summary: { percentage: null } },
      category: 'OPERATIONAL',
    });
    expect(response.indicators.counts.allAccepted).toBe(0);
  });
  it('R2: a newer never-dispatched attempt does not hide the latest dispatched one; only-undispatched students are counted apart', async () => {
    const { activity } = await setup([student, peer, third]);
    const a = await submit(activity.id);
    await seed(a.id, [3, 3]);
    const b = await submit(activity.id);
    const c = await submit(activity.id, peer);
    const response = (await http(teacher).get(progress(activity.id)).expect(200)).body;
    const byStudent = new Map(
      response.items.map((item: { student: { id: string } }) => [item.student.id, item]),
    );
    expect(byStudent.get(student.userId)).toMatchObject({
      attemptCount: 2,
      latestAttempt: { id: a.id, summary: { category: 'ACCEPTED', percentage: 100 } },
      category: 'ACCEPTED',
    });
    expect(byStudent.get(peer.userId)).toMatchObject({
      attemptCount: 1,
      latestAttempt: { id: c.id, summary: { category: 'NOT_DISPATCHED', percentage: null } },
      category: 'NOT_DISPATCHED',
    });
    expect(byStudent.get(third.userId)).toMatchObject({
      attemptCount: 0,
      latestAttempt: null,
      category: 'NO_SUBMISSION',
    });
    expect(response.indicators.counts).toEqual({
      eligible: 3,
      submitted: 1,
      noSubmission: 1,
      notDispatched: 1,
      complete: 1,
      pending: 0,
      operational: 0,
      allAccepted: 1,
    });
    expect(response.indicators.byCategory).toMatchObject({
      ACCEPTED: 1,
      NOT_DISPATCHED: 1,
      NO_SUBMISSION: 1,
      PROCESSING: 0,
    });
    expect(response.indicators.participation).toEqual({
      numerator: 1,
      denominator: 3,
      percentage: 33.33,
    });
    const filtered = (
      await http(teacher)
        .get(progress(activity.id) + '?category=NOT_DISPATCHED')
        .expect(200)
    ).body;
    expect(filtered.items.map((item: { student: { id: string } }) => item.student.id)).toEqual([
      peer.userId,
    ]);
    expect(filtered.indicators).toEqual(response.indicators);
    // The student's own history still lists the newer attempt, labeled for what it is.
    expect((await http().get(history(activity.id)).expect(200)).body.items[0]).toMatchObject({
      id: b.id,
      summary: { category: 'NOT_DISPATCHED' },
    });
  });
  it('excludes revoked students from the current universe and restores their retained latest attempt upon reactivation', async () => {
    const { activity, classroom } = await setup([student, peer]);
    const attempt = await submit(activity.id);
    await seed(attempt.id, [3, 3]);
    await http(teacher)
      .delete(`/api/classrooms/${classroom.id}/enrollments/${student.userId}`)
      .expect(204);
    expect(
      (await http(teacher).get(progress(activity.id)).expect(200)).body.indicators.counts,
    ).toMatchObject({ eligible: 1, submitted: 0, noSubmission: 1 });
    await http(teacher)
      .post(`/api/classrooms/${classroom.id}/enrollments`)
      .send({ email: emails.get(student.userId) })
      .expect(201);
    expect(
      (await http(teacher).get(progress(activity.id)).expect(200)).body.indicators.counts,
    ).toMatchObject({ eligible: 2, submitted: 1, allAccepted: 1 });
  });
  it('returns no-data percentages for an empty universe, and no submissions on a draft without inventing a date', async () => {
    const empty = await setup([]);
    const report = (await http(teacher).get(progress(empty.activity.id)).expect(200)).body;
    expect(report.indicators.participation).toEqual({
      numerator: 0,
      denominator: 0,
      percentage: null,
    });
    expect(report.items).toEqual([]);
    const draft = await setup([student], true);
    const reportDraft = (await http(teacher).get(progress(draft.activity.id)).expect(200)).body;
    expect(reportDraft.acceptanceWindow).toEqual({ from: null, through: null });
    expect(reportDraft.items[0].category).toBe('NO_SUBMISSION');
  });
  it('caps eligible acceptance at close and excludes synthetic records outside the window without deleting history', async () => {
    const { activity, classroom } = await setup();
    const legitimate = await submit(activity.id);
    await seed(legitimate.id, [3, 3]);
    await http(teacher).post(`/api/activities/${activity.id}/close`).expect(200);
    const original = await prisma.attempt.findUniqueOrThrow({ where: { id: legitimate.id } });
    const stored = await run(legitimate.id);
    for (const createdAt of [
      new Date(
        Date.parse(
          (await http(teacher).get(`/api/activities/${activity.id}`).expect(200)).body.openedAt,
        ) - 1000,
      ),
      new Date(Date.now() + 10000),
    ]) {
      await prisma.attempt.create({
        data: {
          ...requestBody(),
          activityId: original.activityId,
          classroomId: original.classroomId,
          questionVersionId: original.questionVersionId,
          studentId: original.studentId,
          enrollmentId: original.enrollmentId,
          createdAt,
          runs: {
            create: {
              number: 1,
              cases: { create: stored.cases.map((item) => ({ testCaseId: item.testCaseId })) },
            },
          },
        },
      });
    }
    const response = (await http(teacher).get(progress(activity.id)).expect(200)).body;
    expect(response.items[0]).toMatchObject({
      attemptCount: 1,
      latestAttempt: { id: legitimate.id, summary: { percentage: 100 } },
    });
    expect(response.acceptanceWindow.through).not.toBeNull();
    expect((await http(teacher).get(teacherHistory(classroom.id)).expect(200)).body.total).toBe(3);
  });
  it('preserves fixed version results after republication and after restarting the API', async () => {
    const { activity, question } = await setup();
    const attempt = await submit(activity.id);
    await seed(attempt.id, [3, 3]);
    const before = (await http().get(results(attempt.id)).expect(200)).body;
    await http(teacher).post(`/api/questions/${question.id}/draft`).expect(200);
    await http(teacher)
      .patch(`/api/questions/${question.id}`)
      .send({ testCases: [{ visibility: 'PUBLIC', stdin: 'new', expectedOutput: 'new' }] })
      .expect(200);
    await http(teacher).post(`/api/questions/${question.id}/publish`).expect(200);
    await app.close();
    app = await open();
    prisma = app.get(PrismaService);
    const after = (await http().get(results(attempt.id)).expect(200)).body;
    delete before.observedAt;
    delete after.observedAt;
    expect(after).toEqual(before);
    expect(engineCalls).toBe(0);
  });
  it('consolidates results saved through the real B12 adapter/HTTP flow without making extra engine calls', async () => {
    const { activity } = await setup();
    const attempt = await submit(activity.id);
    const stub = await startJudge0Stub();
    const adapter = new Judge0HttpAdapter(
      new ConfigService({ JUDGE0_URL: stub.url, JUDGE0_AUTH_TOKEN: null }),
    );
    const connected = await open(adapter);
    try {
      const values = [randomUUID(), randomUUID()];
      stub.state.batchDispatchBody = values.map((token) => ({ token }));
      const client = sessionClient(connected, student);
      await client.post(`/api/attempts/${attempt.id}/dispatch`).expect(200);
      stub.state.batchPollBody = {
        submissions: values.map((token, index) => ({
          token,
          ...sampleResult(index === 0 ? 3 : 4),
        })),
      };
      await client.get(`/api/attempts/${attempt.id}/evaluation`).expect(200);
      const calls = stub.state.requests.length;
      expect((await client.get(results(attempt.id)).expect(200)).body.summary).toMatchObject({
        state: 'COMPLETE',
        percentage: 50,
      });
      await sessionClient(connected, teacher).get(progress(activity.id)).expect(200);
      expect(stub.state.requests).toHaveLength(calls);
      expect(stub.state.posts).toHaveLength(1);
    } finally {
      await connected.close();
      await stub.close();
    }
  });
  it('records acceptance after waiting for the classroom lock, within an opening boundary changed while waiting', async () => {
    const { activity, classroom } = await setup();
    let unlock!: () => void;
    let acquired!: () => void;
    const pause = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    const ready = new Promise<void>((resolve) => {
      acquired = resolve;
    });
    const lock = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Classroom" WHERE "id" = ${classroom.id}::uuid FOR UPDATE`;
      acquired();
      await pause;
      const openedAt = new Date();
      await tx.activity.update({ where: { id: activity.id }, data: { openedAt } });
      return openedAt;
    });
    await ready;
    const pending = http()
      .post(history(activity.id))
      .send(requestBody())
      .then((response) => response);
    try {
      let waiting = false;
      for (let i = 0; i < 100 && !waiting; i++) {
        const rows = await prisma.$queryRaw<
          { count: number }[]
        >`SELECT count(*)::int AS "count" FROM pg_stat_activity
          WHERE datname=current_database() AND usename=current_user AND wait_event_type='Lock' AND query LIKE '%FOR SHARE OF c%'`;
        waiting = rows[0].count > 0;
        if (!waiting) await delay(10);
      }
      expect(waiting).toBe(true);
    } finally {
      unlock();
    }
    const openedAt = await lock;
    const response = await pending;
    expect(response.status).toBe(201);
    expect(Date.parse(response.body.createdAt)).toBeGreaterThanOrEqual(openedAt.getTime());
    // Inside the window (eligible); registered but not dispatched, so counted apart since R2.
    const after = (await http(teacher).get(progress(activity.id)).expect(200)).body;
    expect(after.items[0]).toMatchObject({ attemptCount: 1, category: 'NOT_DISPATCHED' });
    expect(after.indicators.counts).toMatchObject({ submitted: 0, notDispatched: 1 });
  });
  it('sanitizes actual database failures on result, history and progress paths', async () => {
    const url = new URL(testUrl);
    url.port = '1';
    const database = new PrismaService(new ConfigService({ DATABASE_URL: url.toString() }));
    const service = new AttemptResultsService(database);
    const user = {
      id: student.userId,
      name: 'Synthetic student',
      role: 'STUDENT' as const,
      email: emails.get(student.userId) ?? 'synthetic@example.test',
    };
    try {
      for (const call of [
        () => service.results(randomUUID(), user),
        () => service.ownHistory(randomUUID(), { page: 1, pageSize: 20 }, user),
        () => service.teacherHistory(randomUUID(), { page: 1, pageSize: 20 }, teacher.userId),
        () => service.progress(randomUUID(), { page: 1, pageSize: 20 }, teacher.userId),
      ])
        await expect(call()).rejects.toBeInstanceOf(ServiceUnavailableException);
    } finally {
      await database.onApplicationShutdown();
    }
  });
});
