import 'reflect-metadata';
import { ServiceUnavailableException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { PasswordService } from '../../src/modules/users/password.service.js';
import { Judge0HttpAdapter } from '../../src/integrations/judge0/judge0-http.adapter.js';
import { Judge0Port } from '../../src/integrations/judge0/judge0.port.js';
import { AttemptExecutionService } from '../../src/modules/attempts/attempt-execution.service.js';
import { AttemptExecutionStore } from '../../src/modules/attempts/attempt-execution.store.js';
import { EvaluationReconciler } from '../../src/modules/attempts/evaluation-reconciler.js';
import {
  ATTEMPT_QUOTA,
  DEFAULT_ATTEMPT_QUOTA,
  type AttemptQuota,
} from '../../src/modules/attempts/attempt-quota.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { configureHttp } from '../../src/setup-http.js';
import { responseCookie, sessionClient, testPassword, type TestSession } from '../helpers/auth.js';
import { deleteQuestionFixtures } from '../helpers/questions.js';
import { sampleResult, startJudge0Stub } from '../helpers/judge0-stub.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
const testUrl = validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('B12 educational dispatch/polling with real sessions, PostgreSQL and adapter, simulated Judge0 HTTP', () => {
  let app: INestApplication, prisma: PrismaService;
  let teacher: TestSession, otherTeacher: TestSession, student: TestSession, peer: TestSession;
  let stub: Awaited<ReturnType<typeof startJudge0Stub>>;
  let adapter: Judge0HttpAdapter;
  const users: string[] = [],
    classrooms: string[] = [],
    questions: string[] = [];
  const emails = new Map<string, string>();
  const secret = 'B12_PRIVATE_ação_👩🏽‍💻';
  const dispatchPath = (id: string) => `/api/attempts/${id}/dispatch`;
  const evaluationPath = (id: string) => `/api/attempts/${id}/evaluation`;
  const http = (actor = student) => sessionClient(app, actor);
  const dispatch = async (id: string, actor = student) =>
    (await http(actor).post(dispatchPath(id)).expect(200)).body;
  const evaluate = async (id: string, actor = student) =>
    (await http(actor).get(evaluationPath(id)).expect(200)).body;
  async function open() {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Judge0Port)
      .useValue(adapter)
      .compile();
    const result = module.createNestApplication({ logger: false });
    configureHttp(result);
    await result.init();
    return result;
  }
  async function prepared() {
    const classroom = (
      await http(teacher)
        .post('/api/classrooms')
        .send({ name: `B12 ${randomUUID()}` })
        .expect(201)
    ).body;
    classrooms.push(classroom.id);
    const question = (
      await http(teacher)
        .post('/api/questions')
        .send({
          title: 'B12 snapshot',
          statement: 'Leia e imprima.',
          cpuTimeLimitSeconds: 1,
          wallTimeLimitSeconds: 3,
          memoryLimitKb: 64000,
          testCases: [
            { visibility: 'HIDDEN', stdin: secret, expectedOutput: secret + '_expected' },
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
        .send({ title: 'B12 activity', questionVersionId: version.id })
        .expect(201)
    ).body;
    await http(teacher)
      .post(`/api/classrooms/${classroom.id}/enrollments`)
      .send({ email: emails.get(student.userId) })
      .expect(201);
    await http(teacher).post(`/api/activities/${activity.id}/open`).expect(200);
    const body = { requestId: randomUUID(), sourceCode: '# ação 👩🏽‍💻\nprint(input())\n' };
    const attempt = (
      await http().post(`/api/activities/${activity.id}/attempts`).send(body).expect(201)
    ).body;
    return { classroom, question, version, activity, attempt, body };
  }
  const records = (id: string) =>
    prisma.attempt.findUniqueOrThrow({
      where: { id },
      include: {
        runs: {
          orderBy: { number: 'desc' },
          include: { transport: true, cases: { orderBy: { id: 'asc' } } },
        },
      },
    });
  const allowPoll = (runId: string) =>
    prisma.evaluationRunTransport.update({
      where: { runId },
      data: { nextPollAt: new Date(0), pollLeaseId: null },
    });
  const tokens = () => [randomUUID(), randomUUID()];
  function accepted(values = tokens()) {
    stub.state.batchDispatchBody = values.map((token) => ({ token }));
    return values;
  }
  function completed(values: string[], status = 3) {
    stub.state.batchPollBody = {
      submissions: values.map((token) => ({ token, ...sampleResult(status) })),
    };
  }

  beforeAll(async () => {
    stub = await startJudge0Stub();
    adapter = new Judge0HttpAdapter(
      new ConfigService({ JUDGE0_URL: stub.url, JUDGE0_AUTH_TOKEN: null }),
    );
    app = await open();
    prisma = app.get(PrismaService);
    const passwordHash = await app.get(PasswordService).hash(testPassword);
    async function account(role: 'TEACHER' | 'STUDENT'): Promise<TestSession> {
      const user = await prisma.user.create({
        data: {
          name: `Synthetic ${role}`,
          email: `${randomUUID()}@b12.example`,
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
  beforeEach(() => {
    Object.assign(stub.state, {
      batchDispatchBody: undefined,
      batchDispatchStatus: 201,
      batchPollBody: undefined,
      batchPollStatus: 200,
      customBatchDispatch: undefined,
      customBatchPoll: undefined,
      languageBody: undefined,
      versionBody: '1.13.1',
      versionStatus: 200,
      posts: [],
      requests: [],
    });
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
    await stub?.close();
  });

  it('keeps registration/metadata read side-effect free; evaluation of a prepared attempt never dispatches', async () => {
    const { attempt } = await prepared();
    expect(await evaluate(attempt.id)).toEqual({
      attemptId: attempt.id,
      run: { id: attempt.currentRun.id, number: 1 },
      state: 'READY',
      canDispatch: true,
      pollAfterMs: null,
    });
    await http().get(`/api/attempts/${attempt.id}`).expect(200);
    expect(stub.state.requests).toHaveLength(0);
    expect((await records(attempt.id)).runs[0].transport).toBeNull();
  });
  it('persists all cases and runtime metadata BEFORE HTTP without holding SQL locks during the POST', async () => {
    const { attempt, body } = await prepared();
    const values = tokens();
    let inspectionError: unknown;
    stub.state.customBatchDispatch = (res) => {
      void (async () => {
        const run = (await records(attempt.id)).runs[0];
        expect(run.cases.map((item) => item.state)).toEqual(['DISPATCHING', 'DISPATCHING']);
        expect(run.transport).toMatchObject({ languageId: 777, executorVersion: '1.13.1' });
        expect(run.transport?.dispatchStartedAt).toBeInstanceOf(Date);
        await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "EvaluationRun" WHERE "id" = ${run.id}::uuid FOR UPDATE NOWAIT`;
        });
        stub.json(
          res,
          201,
          values.map((token) => ({ token })),
        );
      })().catch((error) => {
        inspectionError = error;
        res.destroy();
      });
    };
    expect(await dispatch(attempt.id)).toMatchObject({ state: 'PROCESSING', canDispatch: false });
    expect(inspectionError).toBeUndefined();
    const run = (await records(attempt.id)).runs[0];
    expect(run.cases.map((item) => item.judgeToken)).toEqual(values);
    const payload = stub.state.posts[0].submissions;
    if (!Array.isArray(payload)) throw new Error('Invalid synthetic batch');
    expect(payload).toHaveLength(2);
    for (const item of payload) {
      expect(item).toMatchObject({
        language_id: 777,
        cpu_time_limit: 1,
        wall_time_limit: 3,
        memory_limit: 64000,
        enable_network: false,
      });
      expect(Buffer.from(item.source_code, 'base64').toString('utf8')).toBe(body.sourceCode);
    }
    expect(
      payload.map((item) => Buffer.from(item.stdin, 'base64').toString('utf8')).sort(),
    ).toEqual(['ação\n', secret].sort());
  });
  it('serializes concurrent dispatch commands into one POST and never resends on later commands', async () => {
    const { attempt } = await prepared();
    accepted();
    const responses = await Promise.all([
      dispatch(attempt.id),
      dispatch(attempt.id),
      dispatch(attempt.id),
    ]);
    expect(responses.every((result) => result.canDispatch === false)).toBe(true);
    expect(stub.state.posts).toHaveLength(1);
    const before = await records(attempt.id);
    await dispatch(attempt.id);
    expect(await records(attempt.id)).toEqual(before);
    expect(stub.state.posts).toHaveLength(1);
  });
  it('preserves an immutable version battery if the teacher edits/publishes before dispatch', async () => {
    const { attempt, question } = await prepared();
    await http(teacher).post(`/api/questions/${question.id}/draft`).expect(200);
    await http(teacher)
      .patch(`/api/questions/${question.id}`)
      .send({ testCases: [{ visibility: 'PUBLIC', stdin: 'changed', expectedOutput: 'changed' }] })
      .expect(200);
    await http(teacher).post(`/api/questions/${question.id}/publish`).expect(200);
    accepted();
    await dispatch(attempt.id);
    const payload = stub.state.posts[0].submissions;
    if (!Array.isArray(payload)) throw new Error('Invalid synthetic batch');
    expect(payload.map((item) => Buffer.from(item.stdin, 'base64').toString('utf8'))).toContain(
      secret,
    );
    expect(payload).toHaveLength(2);
  });
  it('keeps independent partial acceptance/rejection and consults only the accepted token', async () => {
    const { attempt } = await prepared();
    const token = randomUUID();
    stub.state.batchDispatchBody = [{ token }, { language_id: ['synthetic private error'] }];
    expect(await dispatch(attempt.id)).toMatchObject({ state: 'INCOMPLETE', canDispatch: false });
    const run = (await records(attempt.id)).runs[0];
    expect(run.cases.map((item) => item.state)).toEqual(['QUEUED', 'REJECTED']);
    completed([token]);
    expect(await evaluate(attempt.id)).toMatchObject({ state: 'INCOMPLETE', pollAfterMs: null });
    expect((await records(attempt.id)).runs[0].cases.map((item) => item.state)).toEqual([
      'COMPLETED',
      'REJECTED',
    ]);
    expect(stub.state.posts).toHaveLength(1);
  });
  it('retains known tokens when another item is uncertain and never redispatches incomplete work', async () => {
    const { attempt } = await prepared();
    const token = randomUUID();
    stub.state.batchDispatchBody = [{ token }, { unexpected: secret }];
    expect(await dispatch(attempt.id)).toMatchObject({ state: 'INCOMPLETE' });
    completed([token]);
    await evaluate(attempt.id);
    await dispatch(attempt.id);
    expect((await records(attempt.id)).runs[0].cases.map((item) => item.state)).toEqual([
      'COMPLETED',
      'DISPATCH_UNCERTAIN',
    ]);
    expect(stub.state.posts).toHaveLength(1);
  });
  it.each(['timeout', 'disconnect', 'cardinality'] as const)(
    'records uncertain %s without automatic POST retry',
    async (mode) => {
      const { attempt } = await prepared();
      if (mode === 'timeout') stub.state.customBatchDispatch = () => {};
      else if (mode === 'disconnect') stub.state.customBatchDispatch = (res) => res.destroy();
      else stub.state.batchDispatchBody = [{ token: randomUUID() }];
      expect(await dispatch(attempt.id)).toMatchObject({ state: 'INCOMPLETE', canDispatch: false });
      await evaluate(attempt.id);
      await dispatch(attempt.id);
      const run = (await records(attempt.id)).runs[0];
      expect(run.cases.map((item) => item.state)).toEqual([
        'DISPATCH_UNCERTAIN',
        'DISPATCH_UNCERTAIN',
      ]);
      expect(run.cases.every((item) => item.judgeToken === null)).toBe(true);
      expect(stub.state.posts).toHaveLength(1);
    },
  );
  it('leaves READY after metadata failure with zero POST and allows a later explicit dispatch', async () => {
    const { attempt } = await prepared();
    stub.state.languageBody = [];
    await http().post(dispatchPath(attempt.id)).expect(503);
    expect(stub.state.posts).toHaveLength(0);
    expect(await evaluate(attempt.id)).toMatchObject({ state: 'READY', canDispatch: true });
    stub.state.languageBody = undefined;
    accepted();
    await dispatch(attempt.id);
    expect(stub.state.posts).toHaveLength(1);
  });
  it('preserves known confirmations when saving another token fails, then expires only the unconfirmed case', async () => {
    const { attempt } = await prepared();
    const values = accepted();
    const run = (await records(attempt.id)).runs[0];
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b12_reject_token() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."id" = '${run.cases[0].id}'::uuid AND NEW."judgeToken" IS NOT NULL THEN RAISE EXCEPTION 'B12_PRIVATE_storage'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b12_token_failure BEFORE UPDATE ON "CaseResult" FOR EACH ROW EXECUTE FUNCTION b12_reject_token()`,
    );
    try {
      const response = await http().post(dispatchPath(attempt.id)).expect(503);
      expect(response.body.attemptId).toBe(attempt.id);
      expect(JSON.stringify(response.body)).not.toContain(secret);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER b12_token_failure ON "CaseResult"');
      await prisma.$executeRawUnsafe('DROP FUNCTION b12_reject_token()');
    }
    const stored = (await records(attempt.id)).runs[0];
    expect(stored.cases[0].state).toBe('DISPATCHING');
    expect(stored.cases[1]).toMatchObject({ state: 'QUEUED', judgeToken: values[1] });
    await prisma.$executeRaw`UPDATE "CaseResult" SET "updatedAt" = CURRENT_TIMESTAMP - INTERVAL '31 seconds' WHERE "id" = ${run.cases[0].id}::uuid`;
    completed([values[1]]);
    expect(await evaluate(attempt.id)).toMatchObject({ state: 'INCOMPLETE' });
    await dispatch(attempt.id);
    expect((await records(attempt.id)).runs[0].cases.map((item) => item.state)).toEqual([
      'DISPATCH_UNCERTAIN',
      'COMPLETED',
    ]);
    expect(stub.state.posts).toHaveLength(1);
  });
  it('handles a token already associated with another run without rolling back other tokens', async () => {
    const first = await prepared();
    const values = accepted();
    await dispatch(first.attempt.id);
    const second = await prepared();
    const fresh = randomUUID();
    stub.state.batchDispatchBody = [{ token: values[0] }, { token: fresh }];
    expect(await dispatch(second.attempt.id)).toMatchObject({ state: 'INCOMPLETE' });
    const run = (await records(second.attempt.id)).runs[0];
    expect(run.cases[0]).toMatchObject({
      state: 'DISPATCH_UNCERTAIN',
      judgeToken: null,
      errorCode: 'TOKEN_CONFLICT',
    });
    expect(run.cases[1]).toMatchObject({ state: 'QUEUED', judgeToken: fresh });
    expect((await records(first.attempt.id)).runs[0].cases[0].judgeToken).toBe(values[0]);
  });
  it('progresses queued/running/completed, saves private outputs and serves terminal status without more HTTP', async () => {
    const { attempt } = await prepared();
    const values = accepted();
    await dispatch(attempt.id);
    stub.state.batchPollBody = {
      submissions: values.map((token) => ({ token, status: { id: 2 } })),
    };
    expect(await evaluate(attempt.id)).toMatchObject({ state: 'PROCESSING' });
    const run = (await records(attempt.id)).runs[0];
    expect(run.cases.map((item) => item.state)).toEqual(['RUNNING', 'RUNNING']);
    await allowPoll(run.id);
    stub.state.batchPollBody = {
      submissions: values.toReversed().map((token) => ({
        token,
        ...sampleResult(),
        stdout: Buffer.from(secret).toString('base64'),
        stderr: Buffer.from(secret).toString('base64'),
        compile_output: Buffer.from(secret).toString('base64'),
      })),
    };
    const finished = await evaluate(attempt.id);
    expect(finished).toMatchObject({ state: 'FINISHED', canDispatch: false, pollAfterMs: null });
    for (const item of (await records(attempt.id)).runs[0].cases)
      expect(item.result).toMatchObject({ stdout: secret, stderr: secret, compileOutput: secret });
    const requests = stub.state.requests.length;
    for (const actor of [student, teacher]) {
      const result = await evaluate(attempt.id, actor);
      expect(result).toEqual(finished);
      expect(JSON.stringify(result)).not.toContain(secret);
      for (const token of values) expect(JSON.stringify(result)).not.toContain(token);
    }
    expect(stub.state.requests).toHaveLength(requests);
  });
  it('throttles concurrent reads across callers and persists the interval across application restart', async () => {
    const { attempt } = await prepared();
    const values = accepted();
    await dispatch(attempt.id);
    stub.state.batchPollBody = {
      submissions: values.map((token) => ({ token, status: { id: 1 } })),
    };
    await Promise.all([evaluate(attempt.id), evaluate(attempt.id), evaluate(attempt.id, teacher)]);
    const polls = () =>
      stub.state.requests.filter(
        (item) => item.method === 'GET' && item.url.startsWith('/submissions/batch?'),
      ).length;
    expect(polls()).toBe(1);
    await evaluate(attempt.id);
    expect(polls()).toBe(1);
    const run = (await records(attempt.id)).runs[0];
    await prisma.evaluationRunTransport.update({
      where: { runId: run.id },
      data: { nextPollAt: new Date(Date.now() + 10000) },
    });
    await app.close();
    app = await open();
    prisma = app.get(PrismaService);
    await evaluate(attempt.id);
    expect(polls()).toBe(1);
    await allowPoll(run.id);
    completed(values);
    expect(await evaluate(attempt.id)).toMatchObject({ state: 'FINISHED' });
    expect(polls()).toBe(2);
  });
  it('preserves state/token on unavailable reads and resumes GET only', async () => {
    const { attempt } = await prepared();
    const values = accepted();
    await dispatch(attempt.id);
    const before = (await records(attempt.id)).runs[0].cases;
    stub.state.batchPollStatus = 503;
    expect(await evaluate(attempt.id)).toMatchObject({ state: 'PROCESSING' });
    expect((await records(attempt.id)).runs[0].cases).toEqual(before);
    await allowPoll(attempt.currentRun.id);
    stub.state.batchPollStatus = 200;
    completed(values);
    expect(await evaluate(attempt.id)).toMatchObject({ state: 'FINISHED' });
    expect(stub.state.posts).toHaveLength(1);
  });
  it('persists valid partial polling independently; missing/reordered items cannot transfer results', async () => {
    const { attempt } = await prepared();
    const values = accepted();
    await dispatch(attempt.id);
    stub.state.batchPollBody = { submissions: [{ token: values[1], ...sampleResult(4) }] };
    await evaluate(attempt.id);
    const cases = (await records(attempt.id)).runs[0].cases;
    expect(cases[0]).toMatchObject({ state: 'QUEUED', judgeToken: values[0], result: null });
    expect(cases[1]).toMatchObject({ state: 'COMPLETED', result: { status: { id: 4 } } });
    await allowPoll(attempt.currentRun.id);
    completed([values[0]]);
    expect(await evaluate(attempt.id)).toMatchObject({ state: 'FINISHED' });
  });
  it.each([13, 99])(
    'keeps operational engine status %s incomplete without percentage or fabricated wrong answer',
    async (status) => {
      const { attempt } = await prepared();
      const values = accepted();
      await dispatch(attempt.id);
      completed(values, status);
      const response = await evaluate(attempt.id);
      expect(response).toMatchObject({ state: 'INCOMPLETE', pollAfterMs: null });
      expect(response).not.toHaveProperty('percentage');
      const run = (await records(attempt.id)).runs[0];
      expect(run.cases.every((item) => item.state === 'ERROR' && item.result === null)).toBe(true);
      expect(stub.state.posts).toHaveLength(1);
    },
  );
  it('turns stale interrupted dispatch into uncertain on reads, with no new HTTP submission', async () => {
    const { attempt } = await prepared();
    await prisma.evaluationRunTransport.create({
      data: {
        runId: attempt.currentRun.id,
        dispatchStartedAt: new Date(Date.now() - 31000),
        languageId: 777,
        executorVersion: '1.13.1',
      },
    });
    await prisma.caseResult.updateMany({
      where: { runId: attempt.currentRun.id },
      data: { state: 'DISPATCHING' },
    });
    await prisma.$executeRaw`UPDATE "CaseResult" SET "updatedAt" = CURRENT_TIMESTAMP - INTERVAL '31 seconds' WHERE "runId" = ${attempt.currentRun.id}::uuid`;
    expect(await evaluate(attempt.id)).toMatchObject({
      state: 'INCOMPLETE',
      canDispatch: false,
      pollAfterMs: null,
    });
    await dispatch(attempt.id);
    expect(stub.state.requests).toHaveLength(0);
  });
  it('accepts a late original confirmation after uncertainty without opening a new dispatch', async () => {
    const { attempt } = await prepared();
    const run = (await records(attempt.id)).runs[0];
    await prisma.caseResult.updateMany({
      where: { runId: run.id },
      data: { state: 'DISPATCHING' },
    });
    await prisma.caseResult.updateMany({
      where: { runId: run.id },
      data: { state: 'DISPATCH_UNCERTAIN' },
    });
    const token = randomUUID();
    await app
      .get(AttemptExecutionStore)
      .saveDispatch(run.id, run.cases[0].id, { kind: 'submitted', token });
    await app
      .get(AttemptExecutionStore)
      .saveDispatch(run.id, run.cases[1].id, { kind: 'rejected' });
    completed([token]);
    await evaluate(attempt.id);
    await dispatch(attempt.id);
    expect((await records(attempt.id)).runs[0].cases.map((item) => item.state)).toEqual([
      'COMPLETED',
      'REJECTED',
    ]);
    expect(stub.state.posts).toHaveLength(0);
  });
  it('protects terminal results and RUNNING state against delayed GET outcomes, and newer polling leases from old releases', async () => {
    const { attempt } = await prepared();
    const values = accepted();
    await dispatch(attempt.id);
    const run = (await records(attempt.id)).runs[0];
    const store = app.get(AttemptExecutionStore);
    await store.savePoll(run.id, [
      { id: run.cases[0].id, token: values[0], outcome: { kind: 'running' } },
    ]);
    await store.savePoll(run.id, [
      { id: run.cases[0].id, token: values[0], outcome: { kind: 'queued' } },
    ]);
    expect((await records(attempt.id)).runs[0].cases[0].state).toBe('RUNNING');
    completed(values);
    await evaluate(attempt.id);
    const terminal = (await records(attempt.id)).runs[0].cases;
    await store.savePoll(run.id, [
      { id: run.cases[0].id, token: values[0], outcome: { kind: 'error' } },
    ]);
    expect((await records(attempt.id)).runs[0].cases).toEqual(terminal);
    const newer = randomUUID();
    await prisma.evaluationRunTransport.update({
      where: { runId: run.id },
      data: { pollLeaseId: newer, nextPollAt: new Date(Date.now() + 10000) },
    });
    await store.releasePoll(run.id, randomUUID());
    expect((await records(attempt.id)).runs[0].transport?.pollLeaseId).toBe(newer);
  });
  it('denies peer/other teacher and revoked enrollment before metadata/dispatch/poll HTTP', async () => {
    const { attempt, classroom } = await prepared();
    await http(teacher)
      .post(`/api/classrooms/${classroom.id}/enrollments`)
      .send({ email: emails.get(peer.userId) })
      .expect(201);
    for (const actor of [peer, otherTeacher]) {
      await http(actor).get(evaluationPath(attempt.id)).expect(404);
      if (actor === peer) await http(actor).post(dispatchPath(attempt.id)).expect(404);
    }
    await http(teacher).post(dispatchPath(attempt.id)).expect(403);
    await http(teacher)
      .delete(`/api/classrooms/${classroom.id}/enrollments/${student.userId}`)
      .expect(204);
    await http().post(dispatchPath(attempt.id)).expect(404);
    await http().get(evaluationPath(attempt.id)).expect(404);
    expect(stub.state.requests).toHaveLength(0);
  });
  it('revalidates membership after metadata discovery before reserving any HTTP dispatch', async () => {
    const { attempt, classroom } = await prepared();
    const original = adapter.pythonLanguageId.bind(adapter);
    adapter.pythonLanguageId = async () => {
      await http(teacher)
        .delete(`/api/classrooms/${classroom.id}/enrollments/${student.userId}`)
        .expect(204);
      return original();
    };
    try {
      await http().post(dispatchPath(attempt.id)).expect(404);
    } finally {
      adapter.pythonLanguageId = original;
    }
    expect(stub.state.posts).toHaveLength(0);
    const run = (await records(attempt.id)).runs[0];
    expect(run.transport).toBeNull();
    expect(run.cases.every((item) => item.state === 'PREPARED')).toBe(true);
  });
  it('retains tokens and expires a polling lease when result persistence fails, then resumes GET only', async () => {
    const { attempt } = await prepared();
    const values = accepted();
    await dispatch(attempt.id);
    completed(values);
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b12_reject_result() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."state" = 'COMPLETED' THEN RAISE EXCEPTION 'B12_PRIVATE_result'; END IF; RETURN NEW; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b12_result_failure BEFORE UPDATE ON "CaseResult" FOR EACH ROW EXECUTE FUNCTION b12_reject_result()`,
    );
    try {
      await http().get(evaluationPath(attempt.id)).expect(503);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER b12_result_failure ON "CaseResult"');
      await prisma.$executeRawUnsafe('DROP FUNCTION b12_reject_result()');
    }
    const run = (await records(attempt.id)).runs[0];
    expect(run.cases.map((item) => item.judgeToken)).toEqual(values);
    expect(run.transport?.pollLeaseId).not.toBeNull();
    const polls = stub.state.requests.length;
    await evaluate(attempt.id);
    expect(stub.state.requests).toHaveLength(polls);
    await allowPoll(run.id);
    expect(await evaluate(attempt.id)).toMatchObject({ state: 'FINISHED' });
    expect(stub.state.posts).toHaveLength(1);
  });
  it('permits dispatch/consultation of already accepted immutable code after activity closing without accepting new code', async () => {
    const { attempt, activity } = await prepared();
    await http(teacher).post(`/api/activities/${activity.id}/close`).expect(200);
    const values = accepted();
    await dispatch(attempt.id);
    completed(values);
    expect(await evaluate(attempt.id)).toMatchObject({ state: 'FINISHED' });
    await http()
      .post(`/api/activities/${activity.id}/attempts`)
      .send({ requestId: randomUUID(), sourceCode: 'print(99)' })
      .expect(409);
  });
  it('rolls back a failed durable claim before HTTP and allows a subsequent explicit attempt to dispatch', async () => {
    const { attempt } = await prepared();
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b12_reject_claim() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'B12_PRIVATE_claim'; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b12_claim_failure BEFORE INSERT ON "EvaluationRunTransport" FOR EACH ROW EXECUTE FUNCTION b12_reject_claim()`,
    );
    try {
      const result = await http().post(dispatchPath(attempt.id)).expect(503);
      expect(JSON.stringify(result.body)).not.toContain('B12_PRIVATE');
      expect(stub.state.posts).toHaveLength(0);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER b12_claim_failure ON "EvaluationRunTransport"');
      await prisma.$executeRawUnsafe('DROP FUNCTION b12_reject_claim()');
    }
    expect(
      (await records(attempt.id)).runs[0].cases.every((item) => item.state === 'PREPARED'),
    ).toBe(true);
    accepted();
    await dispatch(attempt.id);
    expect(stub.state.posts).toHaveLength(1);
  });
  it('refuses an incomplete reserved battery before any HTTP submission', async () => {
    const { attempt } = await prepared();
    const run = (await records(attempt.id)).runs[0];
    await prisma.caseResult.delete({ where: { id: run.cases[0].id } });
    expect(await dispatch(attempt.id)).toMatchObject({ state: 'INCOMPLETE', canDispatch: false });
    expect(stub.state.requests).toHaveLength(0);
    expect((await records(attempt.id)).runs[0].transport).toBeNull();
  });
  it('sanitizes real database connection errors before dispatch or polling', async () => {
    const url = new URL(testUrl);
    url.port = '1';
    const database = new PrismaService(new ConfigService({ DATABASE_URL: url.toString() }));
    const service = new AttemptExecutionService(
      new AttemptExecutionStore(database, DEFAULT_ATTEMPT_QUOTA),
      adapter,
    );
    const user = {
      id: student.userId,
      role: 'STUDENT' as const,
      name: 'Synthetic student',
      email: emails.get(student.userId) ?? 'synthetic@example.test',
    };
    try {
      await expect(service.dispatch(randomUUID(), user)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      await expect(service.get(randomUUID(), user)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(stub.state.requests).toHaveLength(0);
    } finally {
      await database.onApplicationShutdown();
    }
  });
  it('replays the additive transport migration without changing B11 attempt code, runs or case rows', async () => {
    const pool = new Pool({ connectionString: testUrl });
    const connection = await pool.connect();
    try {
      await connection.query('BEGIN');
      await connection.query('CREATE SCHEMA b12_migration_probe');
      await connection.query('SET LOCAL search_path TO b12_migration_probe');
      const names = [
        '20261107000200_users',
        '20261107000400_questions',
        '20261110000100_auth_sessions',
        '20261114000100_classrooms_enrollments',
        '20261114000200_question_versions',
        '20261119000100_test_case_visibility',
        '20261119000200_activities',
        '20261202000100_attempts_runs',
      ];
      for (const name of names)
        await connection.query(await readFile(`prisma/migrations/${name}/migration.sql`, 'utf8'));
      // Copy a complete synthetic B11 aggregate into the isolated schema.
      const { attempt } = await prepared();
      const record = await records(attempt.id);
      for (const table of [
        'User',
        'Classroom',
        'Enrollment',
        'Question',
        'QuestionVersion',
        'QuestionVersionTestCase',
        'Activity',
        'Attempt',
        'EvaluationRun',
        'CaseResult',
      ]) {
        // JSON record conversion resolves enum types in the isolated schema;
        // direct enum casts cannot cross PostgreSQL schemas implicitly.
        await connection.query(
          `INSERT INTO "${table}" SELECT * FROM json_populate_recordset(NULL::"${table}", (SELECT json_agg(source) FROM public."${table}" source))`,
        );
      }
      const before = [];
      for (const table of ['Attempt', 'EvaluationRun', 'CaseResult'])
        before.push((await connection.query(`SELECT * FROM "${table}" ORDER BY "id"`)).rows);
      await connection.query(
        await readFile('prisma/migrations/20261202000200_attempt_transport/migration.sql', 'utf8'),
      );
      for (const [index, table] of ['Attempt', 'EvaluationRun', 'CaseResult'].entries())
        expect((await connection.query(`SELECT * FROM "${table}" ORDER BY "id"`)).rows).toEqual(
          before[index],
        );
      expect(record.runs[0].cases).toHaveLength(2);
      expect((await connection.query('SELECT * FROM "EvaluationRunTransport"')).rows).toEqual([]);
    } finally {
      await connection.query('ROLLBACK');
      connection.release();
      await pool.end();
    }
  });

  describe('R1 quota: one run in progress and a cooldown between new attempts, per student and activity', () => {
    async function withQuota(
      quota: AttemptQuota,
      work: (server: INestApplication) => Promise<void>,
    ) {
      const module = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(Judge0Port)
        .useValue(adapter)
        .overrideProvider(ATTEMPT_QUOTA)
        .useValue(quota)
        .compile();
      const server = module.createNestApplication({ logger: false });
      configureHttp(server);
      await server.init();
      try {
        await work(server);
      } finally {
        await server.close();
      }
    }
    const register = (
      activityId: string,
      server = app,
      body = { requestId: randomUUID(), sourceCode: 'print(1)\n' },
    ) => sessionClient(server, student).post(`/api/activities/${activityId}/attempts`).send(body);

    it('refuses new code while a run is in progress and for 30 s after the last attempt, with retry hints; replays stay reads', async () => {
      const { activity, attempt, body } = await prepared();
      const values = accepted();
      await dispatch(attempt.id);
      const busy = await register(activity.id).expect(429);
      expect(Object.keys(busy.body).sort()).toEqual([
        'error',
        'message',
        'retryAfterSeconds',
        'statusCode',
      ]);
      expect(busy.body.message).toContain('em andamento');
      expect(busy.body.retryAfterSeconds).toBeGreaterThan(100);
      expect(busy.body.retryAfterSeconds).toBeLessThanOrEqual(120);
      expect(busy.headers['retry-after']).toBe(String(busy.body.retryAfterSeconds));
      expect((await register(activity.id, app, body).expect(201)).body.id).toBe(attempt.id);
      completed(values);
      expect(await evaluate(attempt.id)).toMatchObject({ state: 'FINISHED' });
      const cooling = await register(activity.id).expect(429);
      expect(cooling.body.message).toContain('Aguarde alguns segundos');
      expect(cooling.body.retryAfterSeconds).toBeGreaterThanOrEqual(1);
      expect(cooling.body.retryAfterSeconds).toBeLessThanOrEqual(30);
      expect(await prisma.attempt.count({ where: { activityId: activity.id } })).toBe(1);
      expect(stub.state.posts).toHaveLength(1);
    });
    it('admits new code once the cooldown has elapsed', async () => {
      const { activity } = await prepared();
      await withQuota({ cooldownMs: 3000, inFlightMs: 0 }, async (server) => {
        const refused = await register(activity.id, server).expect(429);
        expect(refused.body.retryAfterSeconds).toBeGreaterThanOrEqual(1);
        expect(refused.body.retryAfterSeconds).toBeLessThanOrEqual(3);
        await pause(refused.body.retryAfterSeconds * 1000);
        await register(activity.id, server).expect(201);
      });
    });
    it('dispatches an older READY attempt only when no other run is in progress, and stops blocking after the bound', async () => {
      const { activity, attempt } = await prepared();
      await withQuota({ cooldownMs: 0, inFlightMs: 1500 }, async (server) => {
        const second = (await register(activity.id, server).expect(201)).body;
        accepted();
        await sessionClient(server, student).post(dispatchPath(attempt.id)).expect(200);
        const refused = await sessionClient(server, student)
          .post(dispatchPath(second.id))
          .expect(429);
        expect(refused.body.retryAfterSeconds).toBeLessThanOrEqual(2);
        const blocked = (await records(second.id)).runs[0];
        expect(blocked.transport).toBeNull();
        expect(blocked.cases.every((item) => item.state === 'PREPARED')).toBe(true);
        expect(stub.state.posts).toHaveLength(1);
        // Nobody polls the first run (closed tab): after the bound it no longer blocks.
        await pause(1600);
        accepted();
        await sessionClient(server, student).post(dispatchPath(second.id)).expect(200);
        expect(stub.state.posts).toHaveLength(2);
      });
    });
  });

  describe('R2 concurrency and the evaluation reconciler', () => {
    const polls = (values: string[]) =>
      stub.state.requests.filter(
        (item) =>
          item.method === 'GET' &&
          item.url.startsWith('/submissions/batch?') &&
          values.some((token) => item.url.includes(token)),
      ).length;
    const waitingOn = async (fragment: string) => {
      for (let i = 0; i < 100; i++) {
        const rows = await prisma.$queryRaw<
          { count: number }[]
        >`SELECT count(*)::int AS "count" FROM pg_stat_activity
          WHERE datname = current_database() AND usename = current_user AND wait_event_type = 'Lock' AND query LIKE ${'%' + fragment + '%'}`;
        if (rows[0].count > 0) return true;
        await pause(10);
      }
      return false;
    };

    it('lets a classmate register while another registration holds its locks, and still serializes one student', async () => {
      const { activity, classroom } = await prepared();
      await http(teacher)
        .post(`/api/classrooms/${classroom.id}/enrollments`)
        .send({ email: emails.get(peer.userId) })
        .expect(201);
      let release!: () => void;
      let held!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const ready = new Promise<void>((resolve) => {
        held = resolve;
      });
      // The student's own registration in progress: the same locks, held open.
      const holder = prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "Classroom" WHERE "id" = ${classroom.id}::uuid FOR SHARE`;
          await tx.$queryRaw`SELECT "id" FROM "Enrollment" WHERE "classroomId" = ${classroom.id}::uuid AND "studentId" = ${student.userId}::uuid FOR NO KEY UPDATE`;
          await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${activity.id}::uuid FOR SHARE`;
          held();
          await gate;
        },
        { timeout: 10000 },
      );
      await ready;
      let own: Promise<request.Response>;
      try {
        const started = Date.now();
        await sessionClient(app, peer)
          .post(`/api/activities/${activity.id}/attempts`)
          .send({ requestId: randomUUID(), sourceCode: 'print(2)\n' })
          .expect(201);
        expect(Date.now() - started).toBeLessThan(1500); // did not wait for the held locks
        own = http()
          .post(`/api/activities/${activity.id}/attempts`)
          .send({ requestId: randomUUID(), sourceCode: 'print(3)\n' })
          .then((response) => response);
        expect(await waitingOn('FOR NO KEY UPDATE')).toBe(true);
      } finally {
        release();
      }
      await holder;
      // After the wait, the quota sees the student's earlier attempt (30 s cooldown).
      expect((await own!).status).toBe(429);
      expect(await prisma.attempt.count({ where: { activityId: activity.id } })).toBe(2);
    });

    it('admits exactly one of two simultaneous new attempts of the same student', async () => {
      const { activity } = await prepared();
      await pause(1100);
      const module = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(Judge0Port)
        .useValue(adapter)
        .overrideProvider(ATTEMPT_QUOTA)
        .useValue({ cooldownMs: 1000, inFlightMs: 0 })
        .compile();
      const server = module.createNestApplication({ logger: false });
      configureHttp(server);
      await server.init();
      try {
        const register = () =>
          sessionClient(server, student)
            .post(`/api/activities/${activity.id}/attempts`)
            .send({ requestId: randomUUID(), sourceCode: 'print(4)\n' });
        const statuses = (await Promise.all([register(), register(), register()]))
          .map((response) => response.status)
          .sort();
        expect(statuses).toEqual([201, 429, 429]);
      } finally {
        await server.close();
      }
      expect(await prisma.attempt.count({ where: { activityId: activity.id } })).toBe(2);
    });

    it('finishes a run whose student closed the tab, sharing the polling slot with student reads and never dispatching', async () => {
      const reconciler = app.get(EvaluationReconciler);
      const { attempt } = await prepared();
      const values = accepted();
      await dispatch(attempt.id);
      stub.state.batchPollBody = {
        submissions: values.map((token) => ({ token, status: { id: 2 } })),
      };
      expect(await evaluate(attempt.id)).toMatchObject({ state: 'PROCESSING' });
      expect(polls(values)).toBe(1);
      // The student's read holds the slot for one interval: the reconciler does not ask again.
      await reconciler.tick();
      expect(polls(values)).toBe(1);
      // The student closes the tab. Once the slot is free, the reconciler alone completes the run.
      const run = (await records(attempt.id)).runs[0];
      await allowPoll(run.id);
      completed(values);
      // Runs left by earlier tests may also be due; each pass takes at most 20, oldest slot first.
      for (let pass = 0; pass < 5 && polls(values) < 2; pass++) await reconciler.tick();
      expect(polls(values)).toBe(2);
      expect((await records(attempt.id)).runs[0].cases.map((item) => item.state)).toEqual([
        'COMPLETED',
        'COMPLETED',
      ]);
      expect(
        (await http().get(`/api/attempts/${attempt.id}/results`).expect(200)).body.summary,
      ).toMatchObject({ state: 'COMPLETE', category: 'ACCEPTED', percentage: 100 });
      // A finished run is no longer due; the student's next read needs no executor call.
      await allowPoll(run.id);
      await reconciler.tick();
      expect(await evaluate(attempt.id)).toMatchObject({ state: 'FINISHED' });
      expect(polls(values)).toBe(2);
      expect(stub.state.posts).toHaveLength(1);
    });

    it('leaves a never-dispatched attempt alone and expires a stale dispatch nobody reads', async () => {
      const reconciler = app.get(EvaluationReconciler);
      const { attempt } = await prepared();
      await reconciler.tick();
      expect(
        (await records(attempt.id)).runs[0].cases.every((item) => item.state === 'PREPARED'),
      ).toBe(true);
      expect(stub.state.posts).toHaveLength(0);
      const other = await prepared();
      await prisma.caseResult.updateMany({
        where: { run: { attemptId: other.attempt.id } },
        data: { state: 'DISPATCHING' },
      });
      await prisma.$executeRaw`UPDATE "CaseResult" SET "updatedAt" = now() - interval '31 seconds' WHERE "runId" = ${other.attempt.currentRun.id}::uuid`;
      await reconciler.tick();
      expect((await records(other.attempt.id)).runs[0].cases.map((item) => item.state)).toEqual([
        'DISPATCH_UNCERTAIN',
        'DISPATCH_UNCERTAIN',
      ]);
      expect(stub.state.posts).toHaveLength(0);
    });
  });
});
