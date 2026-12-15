import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { AppModule } from '../../src/app.module.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { Judge0HttpAdapter } from '../../src/integrations/judge0/judge0-http.adapter.js';
import { Judge0Port } from '../../src/integrations/judge0/judge0.port.js';
import { EvaluationReconciler } from '../../src/modules/attempts/evaluation-reconciler.js';
import { PasswordService } from '../../src/modules/users/password.service.js';
import { STARTER_QUESTIONS } from '../../src/modules/starter-questions/starter-questions.catalog.js';
import { configureHttp } from '../../src/setup-http.js';
import { sampleResult } from '../helpers/judge0-stub.js';

// End-of-class burst (R2): ~40 students register, dispatch and poll at the same time, each
// double-clicking register and dispatch; one in four closes the tab right after dispatching, and
// the in-process reconciler must finish those alone. Real HTTP, real PostgreSQL pool (5
// connections, 2 s timeouts) and an HTTP Judge0 simulator with latency. Opt-in: ./scripts/api test-load.
if (process.env.NODE_ENV !== 'test') throw new Error('Load tests require NODE_ENV=test');
validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

const STUDENTS = Number(process.env.CODELAB_LOAD_STUDENTS ?? '40');
const EXECUTOR_LATENCY_MS = 40; // per HTTP call to the simulated executor
const EXECUTION_MS = 1500; // from acceptance to a final verdict
const POLL_DEADLINE_MS = 60_000;
const closesTab = (index: number) => index % 4 === 3;
const SOURCE = 'n = int(input())\nprint("PAR" if n % 2 == 0 else "IMPAR")\n';

interface Actor {
  id: string;
  email: string;
  cookie: string;
  csrf: string;
}

async function startExecutor() {
  const acceptedAt = new Map<string, number>();
  const counts = { posts: 0, polls: 0 };
  const server: Server = createServer((req, res) => {
    void (async () => {
      await sleep(EXECUTOR_LATENCY_MS);
      const send = (status: number, body: unknown) => {
        res.writeHead(status, {
          'Content-Type': typeof body === 'string' ? 'text/plain' : 'application/json',
        });
        res.end(typeof body === 'string' ? body : JSON.stringify(body));
      };
      if (req.url === '/version') return send(200, '1.13.1');
      if (req.url === '/languages') return send(200, [{ id: 777, name: 'Python (3.12.1)' }]);
      if (req.method === 'POST' && req.url?.startsWith('/submissions/batch?')) {
        let text = '';
        for await (const chunk of req) text += String(chunk);
        const { submissions } = JSON.parse(text) as { submissions: unknown[] };
        counts.posts++;
        return send(
          201,
          submissions.map(() => {
            const token = randomUUID();
            acceptedAt.set(token, Date.now());
            return { token };
          }),
        );
      }
      if (req.method === 'GET' && req.url?.startsWith('/submissions/batch?')) {
        counts.polls++;
        const tokens =
          new URL(req.url, 'http://executor').searchParams.get('tokens')?.split(',') ?? [];
        return send(200, {
          submissions: tokens.map((token) =>
            Date.now() - (acceptedAt.get(token) ?? Infinity) >= EXECUTION_MS
              ? { token, ...sampleResult(3) }
              : {
                  token,
                  status: { id: 2, description: 'Processing' },
                  stdout: null,
                  stderr: null,
                  compile_output: null,
                  time: null,
                  memory: null,
                },
          ),
        });
      }
      send(404, {});
    })().catch(() => res.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    counts,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

function percentile(values: number[], p: number) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]);
}

describe('R2 classroom burst with disposable PostgreSQL and simulated executor', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let executor: Awaited<ReturnType<typeof startExecutor>>;
  let base = '';
  const latencies = new Map<string, number[]>();
  const statuses = new Map<string, Map<number, number>>();

  async function call(
    actor: Actor | null,
    method: string,
    path: string,
    label: string,
    body?: unknown,
  ) {
    const started = performance.now();
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(actor ? { Cookie: actor.cookie, 'X-CSRF-Token': actor.csrf } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const elapsed = performance.now() - started;
    latencies.set(label, [...(latencies.get(label) ?? []), elapsed]);
    const byStatus = statuses.get(label) ?? new Map<number, number>();
    byStatus.set(response.status, (byStatus.get(response.status) ?? 0) + 1);
    statuses.set(label, byStatus);
    return {
      status: response.status,
      body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
      headers: response.headers,
    };
  }
  async function login(email: string, password: string): Promise<Actor> {
    const csrf = await fetch(base + '/api/auth/csrf');
    const bootstrapCookie = csrf.headers.getSetCookie()[0].split(';')[0];
    const { csrfToken } = (await csrf.json()) as { csrfToken: string };
    const response = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: {
        Cookie: bootstrapCookie,
        'X-CSRF-Token': csrfToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });
    if (response.status !== 200) throw new Error(`login ${response.status}`);
    const session = (await response.json()) as { csrfToken: string; user: { id: string } };
    return {
      id: session.user.id,
      email,
      cookie: response.headers.getSetCookie()[0].split(';')[0],
      csrf: session.csrfToken,
    };
  }

  beforeAll(async () => {
    executor = await startExecutor();
    const adapter = new Judge0HttpAdapter(
      new ConfigService({ JUDGE0_URL: executor.url, JUDGE0_AUTH_TOKEN: null }),
    );
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Judge0Port)
      .useValue(adapter)
      .compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.listen(0, '127.0.0.1');
    app.get(EvaluationReconciler).start(); // as main.ts does
    base = await app.getUrl();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app?.close();
    await executor?.close();
  });

  it(`${STUDENTS} students register, dispatch and poll at once without 5xx, duplicates or lost results`, async () => {
    expect(Number(process.env.EVALUATION_RECONCILER_MS)).toBeGreaterThan(0); // the reconciler is on
    // Fixtures (not measured): one teacher, one classroom, an open activity, enrolled students.
    const password = 'synthetic-load-password-123';
    const passwordHash = await app.get(PasswordService).hash(password);
    const users = await Promise.all(
      ['TEACHER', ...Array.from({ length: STUDENTS }, () => 'STUDENT')].map((role) =>
        prisma.user.create({
          data: {
            name: `Synthetic ${role}`,
            email: `${randomUUID()}@load.example`,
            passwordHash,
            role: role as 'TEACHER' | 'STUDENT',
          },
        }),
      ),
    );
    const teacher = await login(users[0].email, password);
    const students: Actor[] = [];
    for (const user of users.slice(1)) students.push(await login(user.email, password)); // scrypt: one at a time
    const classroom = (
      await call(teacher, 'POST', '/api/classrooms', 'setup', { name: 'Carga R2' })
    ).body;
    const question = STARTER_QUESTIONS.find((item) => item.key === 'even-or-odd')!.question;
    const created = (await call(teacher, 'POST', '/api/questions', 'setup', question)).body;
    await call(teacher, 'POST', `/api/questions/${String(created.id)}/publish`, 'setup');
    const version = (
      await call(teacher, 'GET', `/api/questions/${String(created.id)}/versions/1`, 'setup')
    ).body;
    const activity = (
      await call(teacher, 'POST', `/api/classrooms/${String(classroom.id)}/activities`, 'setup', {
        title: 'Carga',
        questionVersionId: version.id,
      })
    ).body;
    for (const student of students)
      await call(teacher, 'POST', `/api/classrooms/${String(classroom.id)}/enrollments`, 'setup', {
        email: student.email,
      });
    await call(teacher, 'POST', `/api/activities/${String(activity.id)}/open`, 'setup');
    expect(statuses.get('setup')?.size).toBe(2); // 200 and 201 only
    latencies.clear();
    statuses.clear();

    // The burst.
    const outcomes: { attemptIds: unknown[]; state: unknown }[] = [];
    let burstOver = false;
    const watcher = (async () => {
      while (!burstOver) {
        await call(
          teacher,
          'GET',
          `/api/activities/${String(activity.id)}/progress?page=1&pageSize=50`,
          'progress',
        );
        await sleep(1000);
      }
    })();
    const started = performance.now();
    await Promise.all(
      students.map(async (student, index) => {
        const body = { requestId: randomUUID(), sourceCode: SOURCE };
        const path = `/api/activities/${String(activity.id)}/attempts`;
        const registered = await Promise.all([
          call(student, 'POST', path, 'register', body),
          call(student, 'POST', path, 'register', body),
        ]);
        const attemptIds = registered.map((item) => item.body.id);
        const attemptId = registered.find((item) => item.status === 201)?.body.id;
        let state: unknown = 'NOT_REGISTERED';
        if (typeof attemptId === 'string') {
          await Promise.all([
            call(student, 'POST', `/api/attempts/${attemptId}/dispatch`, 'dispatch'),
            call(student, 'POST', `/api/attempts/${attemptId}/dispatch`, 'dispatch'),
          ]);
          if (closesTab(index)) {
            outcomes[index] = { attemptIds, state: 'TAB_CLOSED' };
            return;
          }
          const deadline = performance.now() + POLL_DEADLINE_MS;
          for (;;) {
            const evaluation = await call(
              student,
              'GET',
              `/api/attempts/${attemptId}/evaluation`,
              'evaluation',
            );
            state = evaluation.status === 200 ? evaluation.body.state : `HTTP_${evaluation.status}`;
            if (state === 'FINISHED' || state === 'INCOMPLETE' || performance.now() > deadline)
              break;
            await sleep(
              Math.max(500, Number(evaluation.body.pollAfterMs ?? 1000)) + (index % 5) * 50,
            );
          }
        }
        outcomes[index] = { attemptIds, state };
      }),
    );
    const wallMs = Math.round(performance.now() - started);
    burstOver = true;
    await watcher;
    // Nobody reads the closed tabs' attempts any more: only the reconciler can finish them.
    type Progress = { indicators: { counts: Record<string, number> } };
    let progress = (
      await call(
        teacher,
        'GET',
        `/api/activities/${String(activity.id)}/progress?page=1&pageSize=50`,
        'final',
      )
    ).body as Progress;
    const reconcileDeadline = performance.now() + POLL_DEADLINE_MS;
    while (
      progress.indicators.counts.complete < STUDENTS &&
      performance.now() < reconcileDeadline
    ) {
      await sleep(500);
      progress = (
        await call(
          teacher,
          'GET',
          `/api/activities/${String(activity.id)}/progress?page=1&pageSize=50`,
          'final',
        )
      ).body as Progress;
    }
    const settledMs = Math.round(performance.now() - started);

    const report = {
      students: STUDENTS,
      tabsClosed: outcomes.filter((item) => item.state === 'TAB_CLOSED').length,
      wallMs,
      settledMs,
      executor: executor.counts,
      latencyMs: Object.fromEntries(
        [...latencies].map(([label, values]) => [
          label,
          {
            n: values.length,
            p50: percentile(values, 50),
            p95: percentile(values, 95),
            max: percentile(values, 100),
          },
        ]),
      ),
      statuses: Object.fromEntries(
        [...statuses].map(([label, byStatus]) => [label, Object.fromEntries(byStatus)]),
      ),
      finalStates: outcomes.reduce<Record<string, number>>(
        (all, item) => ({ ...all, [String(item.state)]: (all[String(item.state)] ?? 0) + 1 }),
        {},
      ),
      progress: progress.indicators?.counts,
    };
    process.stdout.write(`\nR2_LOAD_REPORT ${JSON.stringify(report)}\n`);

    const serverErrors = [...statuses.values()]
      .flatMap((byStatus) => [...byStatus].filter(([status]) => status >= 500))
      .reduce((sum, [, count]) => sum + count, 0);
    expect(serverErrors).toBe(0);
    // Double-clicks never create a second attempt: both registrations return the same one.
    expect(
      outcomes.every(
        (item) => item.attemptIds.length === 2 && item.attemptIds[0] === item.attemptIds[1],
      ),
    ).toBe(true);
    expect(await prisma.attempt.count({ where: { activityId: String(activity.id) } })).toBe(
      STUDENTS,
    );
    expect(executor.counts.posts).toBe(STUDENTS); // one batch POST per attempt, never retried
    const closed = Array.from({ length: STUDENTS }, (_item, index) => index).filter(
      closesTab,
    ).length;
    expect(report.finalStates).toEqual(
      closed ? { FINISHED: STUDENTS - closed, TAB_CLOSED: closed } : { FINISHED: STUDENTS },
    );
    expect(
      await prisma.caseResult.count({
        where: {
          run: { attempt: { activityId: String(activity.id) } },
          state: { not: 'COMPLETED' },
        },
      }),
    ).toBe(0);
    expect(progress.indicators.counts).toMatchObject({
      eligible: STUDENTS,
      submitted: STUDENTS,
      complete: STUDENTS,
      allAccepted: STUDENTS,
    });
  });
});
