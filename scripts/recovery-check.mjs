// B15 recovery check, run by scripts/test-recovery inside the disposable stack's network.
// `seed` creates synthetic data through the public HTTP API and saves the private state
// (passwords, sessions, identifiers) to the given file; `ready` only reads; `verify` checks,
// after the restore, that the same sessions, accounts and records answer (it logs in again). Prints identifiers and statuses only,
// never passwords, cookies, CSRF tokens or source code.
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';

const [mode, statePath] = process.argv.slice(2);
const base = `${process.env.API_URL ?? 'http://api:3000'}/api`;
const SOURCE = 'print(input())\n';

class Client {
  constructor(cookie, csrf) {
    this.cookie = cookie;
    this.csrf = csrf;
  }
  async request(method, path, expected, body) {
    const headers = { accept: 'application/json' };
    if (this.cookie) headers.cookie = this.cookie;
    if (method !== 'GET') {
      headers['content-type'] = 'application/json';
      if (this.csrf) headers['x-csrf-token'] = this.csrf;
    }
    const response = await fetch(base + path, {
      method,
      headers,
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
    for (const value of response.headers.getSetCookie()) {
      const match = /^codelab_session=([a-f0-9]{64});/.exec(value);
      if (match) this.cookie = `codelab_session=${match[1]}`;
    }
    const text = await response.text();
    if (response.status !== expected) {
      throw new Error(
        `${method} ${path.replace(/[0-9a-f-]{36}/g, ':id')}: HTTP ${response.status}`,
      );
    }
    const data = text ? JSON.parse(text) : undefined;
    if (typeof data?.csrfToken === 'string') this.csrf = data.csrfToken;
    return data;
  }
  async login(email, password) {
    await this.request('GET', '/auth/csrf', 200);
    return this.request('POST', '/auth/login', 200, { email, password });
  }
}

function check(condition, message) {
  if (!condition) throw new Error(`Check failed: ${message}`);
}

async function seed() {
  const state = JSON.parse(await readFile(statePath, 'utf8')); // teacher from create-teacher
  const anonymous = new Client();
  state.student = {
    name: 'Estudante de recuperação',
    email: `student-${randomBytes(6).toString('hex')}@example.test`,
    password: randomBytes(18).toString('hex'),
  };
  await anonymous.request('POST', '/users', 201, state.student);

  const teacher = new Client();
  await teacher.login(state.teacher.email, state.teacher.password);
  const questions = await teacher.request('GET', '/questions?status=PUBLISHED&pageSize=50', 200);
  check(questions.total === 6, 'teacher received the six starter exercises');
  const question = questions.items[0];
  const versions = await teacher.request('GET', `/questions/${question.id}/versions`, 200);
  const classroom = await teacher.request('POST', '/classrooms', 201, {
    name: 'Turma de recuperação',
  });
  await teacher.request('POST', `/classrooms/${classroom.id}/enrollments`, 201, {
    email: state.student.email,
  });
  const activity = await teacher.request('POST', `/classrooms/${classroom.id}/activities`, 201, {
    title: 'Atividade de recuperação',
    questionVersionId: versions.items[0].id,
  });
  await teacher.request('POST', `/activities/${activity.id}/open`, 200);

  const student = new Client();
  await student.login(state.student.email, state.student.password);
  const requestId = randomUUID();
  const attempt = await student.request('POST', `/activities/${activity.id}/attempts`, 201, {
    requestId,
    sourceCode: SOURCE,
  });
  Object.assign(state, {
    teacherSession: { cookie: teacher.cookie, csrf: teacher.csrf },
    studentSession: { cookie: student.cookie, csrf: student.csrf },
    classroomId: classroom.id,
    activityId: activity.id,
    questionVersionId: versions.items[0].id,
    attemptId: attempt.id,
    requestId,
  });
  await writeFile(statePath, JSON.stringify(state), { mode: 0o600 });
  console.log(
    JSON.stringify({
      seeded: { classroom: classroom.id, activity: activity.id, attempt: attempt.id },
    }),
  );
}

async function verify() {
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  const ready = await new Client().request('GET', '/health/ready', 200);
  check(ready.database === 'up', 'database ready');

  // Sessions issued before the backup still authenticate after the restore.
  const teacher = new Client(state.teacherSession.cookie, state.teacherSession.csrf);
  const student = new Client(state.studentSession.cookie, state.studentSession.csrf);
  check(
    (await teacher.request('GET', '/auth/me', 200)).user?.email === state.teacher.email,
    'teacher session',
  );
  check(
    (await student.request('GET', '/auth/me', 200)).user?.email === state.student.email,
    'student session',
  );

  const classrooms = await teacher.request('GET', '/classrooms', 200);
  check(
    classrooms.items.some((item) => item.id === state.classroomId),
    'classroom restored',
  );
  const enrollments = await teacher.request(
    'GET',
    `/classrooms/${state.classroomId}/enrollments`,
    200,
  );
  check(
    enrollments.items.some((item) => item.student.email === state.student.email),
    'enrollment restored',
  );
  const activity = await student.request('GET', `/activities/${state.activityId}`, 200);
  check(
    activity.status === 'OPEN' && activity.questionVersion.id === state.questionVersionId,
    'activity restored',
  );

  const attempt = await student.request('GET', `/attempts/${state.attemptId}`, 200);
  check(attempt.sourceCode === SOURCE && attempt.runs.length === 1, 'attempt and run restored');
  // Same requestId and code: replay of the restored attempt, not a new one.
  const replay = await student.request('POST', `/activities/${state.activityId}/attempts`, 201, {
    requestId: state.requestId,
    sourceCode: SOURCE,
  });
  check(replay.id === state.attemptId, 'registration replay returns the restored attempt');
  const progress = await teacher.request('GET', `/activities/${state.activityId}/progress`, 200);
  check(
    progress.indicators.counts.eligible === 1 && progress.indicators.counts.notDispatched === 1,
    'progress counts the restored, undispatched attempt',
  );

  // Passwords (hashes) were restored: fresh logins work for both accounts.
  await new Client().login(state.teacher.email, state.teacher.password);
  await new Client().login(state.student.email, state.student.password);
  const questions = await teacher.request('GET', '/questions?status=PUBLISHED&pageSize=50', 200);
  check(questions.total === 6, 'starter exercises not duplicated by the restore');
  console.log(
    JSON.stringify({ verified: { activity: state.activityId, attempt: state.attemptId } }),
  );
}

// Read-only (GETs never write): the API answers with the current data and sessions.
async function ready() {
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  check(
    (await new Client().request('GET', '/health/ready', 200)).database === 'up',
    'database ready',
  );
  const teacher = new Client(state.teacherSession.cookie, state.teacherSession.csrf);
  check(
    (await teacher.request('GET', '/auth/me', 200)).user?.email === state.teacher.email,
    'teacher session',
  );
  const activity = await teacher.request('GET', `/activities/${state.activityId}`, 200);
  check(activity.status === 'OPEN', 'activity still open');
  console.log(JSON.stringify({ ready: { activity: state.activityId } }));
}

const run = { seed, ready, verify }[mode];
if (!run || !statePath) {
  console.error('Usage: node recovery-check.mjs <seed|ready|verify> <state.json>');
  process.exit(2);
}
await run();
