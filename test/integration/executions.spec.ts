import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { Judge0HttpAdapter } from '../../src/integrations/judge0/judge0-http.adapter.js';
import { Judge0Port } from '../../src/integrations/judge0/judge0.port.js';
import { PRACTICE_LIMIT, PRACTICE_QUOTA } from '../../src/modules/executions/executions.service.js';
import { PasswordService } from '../../src/modules/users/password.service.js';
import { configureHttp } from '../../src/setup-http.js';
import { responseCookie, sessionClient, testPassword, type TestSession } from '../helpers/auth.js';
import { sampleResult, startJudge0Stub } from '../helpers/judge0-stub.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('Practice executions (real API/PostgreSQL/sessions, simulated Judge0 HTTP)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let stub: Awaited<ReturnType<typeof startJudge0Stub>>;
  let adapter: Judge0HttpAdapter;
  let owner: TestSession;
  let other: TestSession;
  const users: string[] = [];
  const input = { sourceCode: 'print("hello")', stdin: 'olá\n', expectedOutput: 'hello\n' };
  async function openApp() {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Judge0Port)
      .useValue(adapter)
      .compile();
    const instance = module.createNestApplication({ logger: false });
    configureHttp(instance);
    await instance.init();
    return instance;
  }
  async function account(): Promise<TestSession> {
    const passwordHash = await app.get(PasswordService).hash(testPassword);
    const user = await prisma.user.create({
      data: { name: 'Synthetic practice', email: `${randomUUID()}@r1.example`, passwordHash },
    });
    users.push(user.id);
    const csrf = await request(app.getHttpServer()).get('/api/auth/csrf').expect(200);
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Cookie', responseCookie(csrf))
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: user.email, password: testPassword })
      .expect(200);
    return { userId: user.id, cookie: responseCookie(login), csrfToken: login.body.csrfToken };
  }
  const post = (actor = owner) => sessionClient(app, actor).post('/api/executions').send(input);
  const submit = async (actor = owner) => post(actor).expect(202);
  const read = (id: string, actor = owner) =>
    sessionClient(app, actor).get(`/api/executions/${id}`);
  // The executor is read at most once per interval; tests open the next read explicitly.
  const allowPoll = (id: string) =>
    prisma.codeExecution.update({ where: { id }, data: { nextPollAt: new Date(0) } });
  const executorReads = () =>
    stub.state.requests.filter(
      (item) => item.method === 'GET' && item.url.startsWith('/submissions/'),
    ).length;

  beforeAll(async () => {
    stub = await startJudge0Stub();
    adapter = new Judge0HttpAdapter(
      new ConfigService({ JUDGE0_URL: stub.url, JUDGE0_AUTH_TOKEN: null }),
    );
    app = await openApp();
    prisma = app.get(PrismaService);
    owner = await account();
    other = await account();
  });
  beforeEach(async () => {
    Object.assign(stub.state, {
      dispatch: 'success',
      pollBody: undefined,
      pollStatus: 200,
      posts: [],
      requests: [],
      customPoll: undefined,
    });
    // Each test starts with no execution in flight and an empty practice window.
    await prisma.codeExecution.updateMany({
      where: { state: { in: ['DISPATCHING', 'QUEUED', 'RUNNING'] } },
      data: { state: 'ERROR', errorCode: 'TEST_RESET' },
    });
    await prisma.authRateLimit.deleteMany();
  });
  afterAll(async () => {
    // This entire database belongs to the disposable runner, never development.
    if (prisma) {
      await prisma.codeExecution.deleteMany();
      await prisma.authSession.deleteMany({ where: { userId: { in: users } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
    await stub?.close();
  });

  it('requires a signed-in account and CSRF before validation, storage or the executor', async () => {
    await request(app.getHttpServer()).post('/api/executions').send(input).expect(401);
    await request(app.getHttpServer()).get(`/api/executions/${randomUUID()}`).expect(401);
    await request(app.getHttpServer())
      .post('/api/executions')
      .set('Cookie', owner.cookie)
      .send(input)
      .expect(403);
    expect(await prisma.codeExecution.count({ where: { userId: owner.userId } })).toBe(0);
    expect(stub.state.requests).toHaveLength(0);
  });
  it('persists the owner before POST, retains the private token, and returns only a public execution ID', async () => {
    const response = await submit();
    expect(Object.keys(response.body).sort()).toEqual([
      'createdAt',
      'errorCode',
      'id',
      'language',
      'result',
      'state',
    ]);
    expect(response.body).toMatchObject({ state: 'QUEUED', language: 'python3', result: null });
    const stored = await prisma.codeExecution.findUniqueOrThrow({
      where: { id: response.body.id },
    });
    expect(stored.userId).toBe(owner.userId);
    expect(stored.languageId).toBe(777);
    expect(stored.judgeToken).toBe(stub.state.tokens.at(-1));
    expect(stored.sourceCode).toBe('print("hello")');
    expect(JSON.stringify(response.body)).not.toContain(stored.judgeToken);
  });
  it('serves executions only to their owner; legacy anonymous rows stay unreachable', async () => {
    const response = await submit();
    await read(response.body.id, other).expect(404);
    const legacy = await prisma.codeExecution.create({
      data: { sourceCode: 'pass', languageId: 777, state: 'COMPLETED' },
    });
    await read(legacy.id).expect(404);
    expect(executorReads()).toBe(0);
  });
  it('tracks queued/running/completed and serves the persisted result without another executor call', async () => {
    const response = await submit();
    const id = response.body.id;
    stub.state.pollBody = { status: { id: 1 } };
    expect((await read(id).expect(200)).body.state).toBe('QUEUED');
    stub.state.pollBody = { status: { id: 2 } };
    await allowPoll(id);
    expect((await read(id).expect(200)).body.state).toBe('RUNNING');
    stub.state.pollBody = sampleResult();
    await allowPoll(id);
    const completed = await sessionClient(app, owner)
      .get(`/api/executions/${id}?fields=*&token=ignored`)
      .expect(200);
    expect(completed.body.state).toBe('COMPLETED');
    expect(completed.body.result.stdout).toBe('olá 👩🏽‍💻\n');
    expect(completed.body.result.status).toEqual({ id: 3, description: 'Accepted' });
    const count = stub.state.requests.length;
    await app.close();
    app = await openApp();
    prisma = app.get(PrismaService);
    expect((await read(id).expect(200)).body).toEqual(completed.body);
    expect(stub.state.requests).toHaveLength(count);
  });
  it('reads the executor at most once per interval, whatever the client polling rate', async () => {
    const response = await submit();
    stub.state.pollBody = { status: { id: 1 } };
    await Promise.all([
      read(response.body.id).expect(200),
      read(response.body.id).expect(200),
      read(response.body.id).expect(200),
    ]);
    expect(executorReads()).toBe(1);
    const stored = await prisma.codeExecution.findUniqueOrThrow({
      where: { id: response.body.id },
    });
    expect(stored.nextPollAt.getTime() - Date.now()).toBeLessThanOrEqual(
      PRACTICE_QUOTA.pollIntervalMs,
    );
  });
  it('allows one execution in flight per account, independently for other accounts, until it ends', async () => {
    const first = await submit();
    const busy = await post().expect(429);
    expect(Object.keys(busy.body).sort()).toEqual([
      'error',
      'message',
      'retryAfterSeconds',
      'statusCode',
    ]);
    expect(busy.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(busy.body.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect(busy.headers['retry-after']).toBe(String(busy.body.retryAfterSeconds));
    await submit(other);
    expect((await read(first.body.id).expect(200)).body.state).toBe('COMPLETED');
    await submit();
    expect(stub.state.posts).toHaveLength(3);
  });
  it('stops counting an execution nobody polled after the in-flight bound', async () => {
    await prisma.codeExecution.create({
      data: {
        userId: owner.userId,
        sourceCode: 'pass',
        languageId: 777,
        state: 'QUEUED',
        judgeToken: randomUUID(),
        createdAt: new Date(Date.now() - PRACTICE_QUOTA.inFlightMs - 1000),
      },
    });
    await submit();
  });
  it('serializes concurrent submissions of one account into a single executor POST', async () => {
    const responses = await Promise.all([post(), post(), post()]);
    expect(responses.map((item) => item.status).sort()).toEqual([202, 429, 429]);
    expect(stub.state.posts).toHaveLength(1);
    expect(
      await prisma.codeExecution.count({ where: { userId: owner.userId, state: 'QUEUED' } }),
    ).toBe(1);
  });
  it('limits each account per 15-minute window without storing a row or contacting the executor', async () => {
    const bucket = Math.floor(Date.now() / PRACTICE_LIMIT.windowMs);
    const key = createHash('sha256')
      .update(`${PRACTICE_LIMIT.kind}:${owner.userId}:${bucket}`)
      .digest('hex');
    await prisma.authRateLimit.create({
      data: {
        key,
        attempts: PRACTICE_LIMIT.maximum,
        expiresAt: new Date((bucket + 1) * PRACTICE_LIMIT.windowMs),
      },
    });
    const before = await prisma.codeExecution.count();
    const limited = await post().expect(429);
    expect(limited.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(limited.body.retryAfterSeconds).toBeLessThanOrEqual(PRACTICE_LIMIT.windowMs / 1000);
    expect(await prisma.codeExecution.count()).toBe(before);
    expect(stub.state.posts).toHaveLength(0);
    await submit(other);
  });
  it.each(['disconnect', 'missing-token', 'server-error'] as const)(
    'keeps uncertain dispatch %s without resending it on GET',
    async (dispatch) => {
      stub.state.dispatch = dispatch;
      const response = await submit();
      expect(response.body.state).toBe('DISPATCH_UNCERTAIN');
      const stored = await prisma.codeExecution.findUniqueOrThrow({
        where: { id: response.body.id },
      });
      expect(stored.judgeToken).toBeNull();
      await read(response.body.id).expect(200);
      expect(stub.state.posts).toHaveLength(1);
    },
  );
  it('records definite rejection without forwarding executor details', async () => {
    stub.state.dispatch = 'reject';
    const response = await submit();
    expect(response.body.state).toBe('REJECTED');
    expect(response.body.errorCode).toBe('EXECUTOR_REJECTED');
    expect(JSON.stringify(response.body)).not.toContain('private executor details');
  });
  it('preserves tokens/state during read failure and recovers by polling, without POST', async () => {
    const response = await submit();
    const id = response.body.id;
    stub.state.pollStatus = 503;
    await read(id).expect(503);
    expect((await prisma.codeExecution.findUniqueOrThrow({ where: { id } })).state).toBe('QUEUED');
    stub.state.pollStatus = 200;
    await allowPoll(id);
    expect((await read(id).expect(200)).body.state).toBe('COMPLETED');
    expect(stub.state.posts).toHaveLength(1);
  });
  it.each([13, 99])('stores status %s as operational error with no accepted result', async (id) => {
    const response = await submit();
    stub.state.pollBody = sampleResult(id);
    const result = await read(response.body.id).expect(200);
    expect(result.body).toMatchObject({
      state: 'ERROR',
      result: null,
      errorCode: 'EXECUTOR_ERROR',
    });
  });
  it('does not overwrite a completed result with a late running response', async () => {
    const response = await submit();
    const id = response.body.id;
    let release: () => void = () => undefined;
    let entered: () => void = () => undefined;
    const firstEntered = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let count = 0;
    stub.state.customPoll = (res) => {
      if (++count === 1) {
        release = () => stub.json(res, 200, { status: { id: 2 } });
        entered();
      } else stub.json(res, 200, sampleResult());
    };
    const older = read(id).then((result) => result);
    try {
      await firstEntered;
      await allowPoll(id);
      expect((await read(id).expect(200)).body.state).toBe('COMPLETED');
    } finally {
      release();
    }
    expect((await older).body.state).toBe('COMPLETED');
  });
  it('marks an interrupted old dispatch as uncertain, never starting a new POST', async () => {
    const stored = await prisma.codeExecution.create({
      data: {
        userId: owner.userId,
        sourceCode: 'pass',
        languageId: 777,
        createdAt: new Date(Date.now() - PRACTICE_QUOTA.staleDispatchMs - 5000),
      },
    });
    const result = await read(stored.id).expect(200);
    expect(result.body.state).toBe('DISPATCH_UNCERTAIN');
    expect(stub.state.posts).toHaveLength(0);
  });
  it('does not POST to the engine if storing the execution fails, and hides the database error', async () => {
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION r1_reject_practice() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'R1_PRIVATE_practice'; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER r1_practice_failure BEFORE INSERT ON "CodeExecution" FOR EACH ROW EXECUTE FUNCTION r1_reject_practice()`,
    );
    try {
      const result = await post().expect(503);
      expect(JSON.stringify(result.body)).not.toContain('R1_PRIVATE');
      expect(result.body.executionId).toBeUndefined();
      expect(stub.state.posts).toHaveLength(0);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER r1_practice_failure ON "CodeExecution"');
      await prisma.$executeRawUnsafe('DROP FUNCTION r1_reject_practice()');
    }
  });
  it('returns 404 for an unknown public identifier without contacting the executor', async () => {
    await read(randomUUID()).expect(404);
    expect(stub.state.requests).toHaveLength(0);
  });
});
