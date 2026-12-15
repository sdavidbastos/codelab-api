import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { assertResponse, operations, record, validateSchema } from './contracts.js';

interface Actor {
  cookie?: string;
  csrfToken?: string;
}
export interface FlowCredentials {
  email: string;
  password: string;
}
export async function backendContractFlow(options: {
  baseUrl: () => string;
  teacher: FlowCredentials;
  otherTeacher: FlowCredentials;
  restart: () => Promise<void>;
}) {
  const covered = new Set<string>();
  let requests = 0;
  const check = (value: unknown, message: string): void => {
    if (!value) throw new Error('B14 flow assertion: ' + message);
  };
  const text = (value: unknown): string => {
    if (typeof value !== 'string') throw new Error('B14 missing string field');
    return value;
  };
  const body = (value: unknown): Record<string, unknown> => {
    if (!record(value)) throw new Error('B14 expected object');
    return value;
  };
  const list = (value: unknown): unknown[] => {
    if (!Array.isArray(value)) throw new Error('B14 expected array');
    return value;
  };
  async function send(
    operationId: string,
    status: number,
    actor: Actor = {},
    input: {
      params?: Record<string, string>;
      query?: Record<string, string>;
      body?: unknown;
      noCsrf?: boolean;
    } = {},
  ) {
    const entry = operations.get(operationId);
    if (!entry) throw new Error('B14 undocumented operation');
    const path = entry.path.replace(/\{([^}]+)\}/g, (_match, name: string) =>
      encodeURIComponent(input.params?.[name] ?? ''),
    );
    const url =
      options.baseUrl() +
      path +
      (input.query ? '?' + new URLSearchParams(input.query).toString() : '');
    const headers: Record<string, string> = { Accept: 'application/json', Connection: 'close' };
    if (actor.cookie) headers.Cookie = actor.cookie;
    if (actor.csrfToken && !input.noCsrf) headers['X-CSRF-Token'] = actor.csrfToken;
    if (input.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      if (
        status < 400 &&
        record(entry.operation.requestBody) &&
        record(entry.operation.requestBody.content) &&
        record(entry.operation.requestBody.content['application/json'])
      ) {
        const schema = entry.operation.requestBody.content['application/json'].schema;
        if (record(schema) && typeof schema.$ref === 'string')
          check(
            validateSchema(schema.$ref.split('/').at(-1) ?? '', input.body),
            'request schema ' + operationId,
          );
      }
    }
    let response: Response;
    try {
      response = await fetch(url, {
        method: entry.method.toUpperCase(),
        headers,
        body: input.body === undefined ? undefined : JSON.stringify(input.body),
        signal: AbortSignal.timeout(20000),
        redirect: 'error',
      });
    } catch {
      throw new Error('B14 HTTP failure at ' + operationId);
    }
    requests++;
    covered.add(operationId);
    check(
      response.status === status,
      operationId + ' expected ' + status + ' received ' + response.status,
    );
    let payload: unknown;
    if (status !== 204) {
      try {
        payload = await response.json();
      } catch {
        throw new Error('B14 non-JSON response ' + operationId);
      }
    } else check((await response.text()) === '', 'empty 204 ' + operationId);
    assertResponse(operationId, response.status, payload);
    const cookie = response.headers.get('set-cookie');
    if (cookie) actor.cookie = cookie.split(';')[0];
    if (record(payload) && typeof payload.csrfToken === 'string')
      actor.csrfToken = payload.csrfToken;
    return status === 204 ? {} : body(payload);
  }
  async function login(credentials: FlowCredentials) {
    const actor: Actor = {};
    await send('bootstrapSession', 200, actor);
    await send('login', 200, actor, { body: credentials });
    return actor;
  }
  const teacher = await login(options.teacher),
    other = await login(options.otherTeacher);
  await send('getOpenApi', 200);
  await send('getHealth', 200);
  await send('getReadiness', 200);
  await send('getSession', 200, teacher);
  const password = 'synthetic-contract-session-123';
  const email = `${randomUUID()}@b14.example`,
    peerEmail = `${randomUUID()}@b14.example`;
  const studentUser = await send(
    'registerStudent',
    201,
    {},
    { body: { name: 'Synthetic student', email, password } },
  );
  await send(
    'registerStudent',
    201,
    {},
    { body: { name: 'Synthetic peer', email: peerEmail, password } },
  );
  const student = await login({ email, password }),
    peer = await login({ email: peerEmail, password });
  await send('createClassroom', 403, student, { body: { name: 'Forbidden class' } });
  const classroom = await send('createClassroom', 201, teacher, {
    body: { name: 'B14 contract classroom', description: 'Synthetic flow' },
  });
  const classroomId = text(classroom.id);
  await send('listClassrooms', 200, teacher, { query: { pageSize: '1' } });
  await send('getClassroom', 200, teacher, { params: { id: classroomId } });
  await send('updateClassroom', 200, teacher, {
    params: { id: classroomId },
    body: { description: 'Updated synthetic class' },
  });
  for (const member of [email, peerEmail])
    await send('enrollStudent', 201, teacher, { params: { classroomId }, body: { email: member } });
  await send('listEnrollments', 200, teacher, {
    params: { classroomId },
    query: { pageSize: '1' },
  });
  await send('getClassroom', 404, other, { params: { id: classroomId } });
  const disposable = await send('createQuestion', 201, teacher, {
    body: { title: 'Disposable draft', statement: 'This is an unpublished synthetic draft.' },
  });
  await send('deleteQuestion', 204, teacher, { params: { id: text(disposable.id) } });
  const hiddenInput = '1029384756 314159265\n',
    hiddenExpected = '1343544021\n';
  const question = await send('createQuestion', 201, teacher, {
    body: {
      title: 'B14 sum Python',
      statement: 'Leia dois inteiros e imprima a soma.',
      testCases: [
        {
          visibility: 'HIDDEN',
          stdin: hiddenInput,
          expectedOutput: hiddenExpected,
          explanation: 'Private synthetic check',
        },
        {
          visibility: 'PUBLIC',
          stdin: '1 2\n',
          expectedOutput: '3\n',
          explanation: 'Public example.',
        },
      ],
    },
  });
  const id = text(question.id);
  await send('updateQuestion', 200, teacher, {
    params: { id },
    body: { learningObjective: 'Verificar soma e leitura.' },
  });
  await send('listQuestions', 200, teacher);
  await send('getQuestion', 200, teacher, { params: { id } });
  await send('getQuestion', 404, other, { params: { id } });
  await send('publishQuestion', 200, teacher, { params: { id }, body: {} });
  const version = await send('getVersion', 200, teacher, { params: { id, versionNumber: '1' } });
  const preview = await send('previewVersion', 200, teacher, {
    params: { id, versionNumber: '1' },
  });
  check(!JSON.stringify(preview).includes(hiddenInput.trim()), 'preview hidden values');
  await send('listVersions', 200, teacher, { params: { id }, query: { pageSize: '1' } });
  const activity = await send('createActivity', 201, teacher, {
    params: { classroomId },
    body: { title: 'B14 sum activity', questionVersionId: version.id },
  });
  const activityId = text(activity.id);
  await send('getActivity', 404, student, { params: { id: activityId } });
  await send('openActivity', 200, teacher, { params: { id: activityId }, body: {} });
  await send('listActivities', 200, student, { params: { classroomId }, query: { pageSize: '1' } });
  const publicActivity = await send('getActivity', 200, student, { params: { id: activityId } });
  check(!JSON.stringify(publicActivity).includes(hiddenInput.trim()), 'activity hidden values');
  await send('openQuestionDraft', 200, teacher, { params: { id }, body: {} });
  await send('publishQuestion', 200, teacher, { params: { id }, body: {} });
  const fixed = await send('getActivity', 200, student, { params: { id: activityId } });
  check(body(fixed.questionVersion).id === version.id, 'fixed published version');
  const specifications = [
    {
      name: 'correct',
      sourceCode: 'a, b = map(int, input().split())\nprint(a + b)\n',
      percentage: 100,
      category: 'ACCEPTED',
    },
    { name: 'wrong', sourceCode: 'print(0)\n', percentage: 0, category: 'WRONG_ANSWER' },
    {
      name: 'echo',
      sourceCode: 'import sys\nsys.stdout.write(sys.stdin.read())\n',
      percentage: 0,
      category: 'WRONG_ANSWER',
    },
    {
      name: 'runtime',
      sourceCode: 'raise SystemExit(1)\n',
      percentage: 0,
      category: 'PROGRAM_ERROR',
    },
  ];
  let firstAttempt = '',
    lastAttempt = '';
  let expectedPublicCases = 0;
  for (const [index, specification] of specifications.entries()) {
    const requestId = randomUUID();
    const input = { requestId, sourceCode: specification.sourceCode };
    if (index > 0) {
      // R1 quota: new code within 30 s of the previous attempt is refused with a retry hint, then accepted.
      const limited = await send('registerAttempt', 429, student, {
        params: { activityId },
        body: input,
      });
      const wait = limited.retryAfterSeconds;
      check(typeof wait === 'number' && wait >= 1 && wait <= 30, 'attempt cooldown hint');
      await pause(Number(wait) * 1000);
    }
    const attempt = await send('registerAttempt', 201, student, {
      params: { activityId },
      body: input,
    });
    const attemptId = text(attempt.id);
    lastAttempt = attemptId;
    if (index === 0) firstAttempt = attemptId;
    check(
      (await send('registerAttempt', 201, student, { params: { activityId }, body: input })).id ===
        attemptId,
      'idempotent registration',
    );
    await send('registerAttempt', 409, student, {
      params: { activityId },
      body: { ...input, sourceCode: 'print(99)' },
    });
    await send('getAttempt', 200, student, { params: { id: attemptId } });
    const pending = await send('getAttemptResults', 200, student, { params: { id: attemptId } });
    check(body(pending.summary).percentage === null, 'pending nullable percentage');
    await send('dispatchAttempt', 403, student, { params: { id: attemptId }, noCsrf: true });
    await Promise.all([
      send('dispatchAttempt', 200, student, { params: { id: attemptId }, body: {} }),
      send('dispatchAttempt', 200, student, { params: { id: attemptId }, body: {} }),
    ]);
    if (index === 0) await options.restart();
    const deadline = Date.now() + 45000;
    let final: Record<string, unknown> = {};
    while (Date.now() < deadline) {
      await send('pollEvaluation', 200, student, { params: { id: attemptId } });
      final = await send('getAttemptResults', 200, student, { params: { id: attemptId } });
      if (body(final.summary).state === 'COMPLETE') break;
      check(body(final.summary).category !== 'OPERATIONAL', 'unexpected real operational state');
      await pause(1100);
    }
    check(
      body(final.summary).percentage === specification.percentage,
      'program percentage ' + specification.name,
    );
    check(
      body(final.summary).category === specification.category,
      'program category ' + specification.name,
    );
    expectedPublicCases = list(final.cases).length;
    check(expectedPublicCases === 1, 'public feedback count');
    check(
      !JSON.stringify(final).includes(hiddenInput.trim()) &&
        !JSON.stringify(final).includes(hiddenExpected.trim()),
      'hidden echo/expected output privacy',
    );
    const authored = await send('getAttemptResults', 200, teacher, { params: { id: attemptId } });
    check(list(authored.cases).length === 2, 'author private feedback');
    await send('getRunResults', 200, student, { params: { id: attemptId, runNumber: '1' } });
    await send('getAttemptResults', 404, peer, { params: { id: attemptId } });
    await send('getAttemptResults', 404, other, { params: { id: attemptId } });
    await send('getAttemptResults', 400, student, {
      params: { id: attemptId },
      query: { fields: '*' },
    });
    await send('dispatchAttempt', 200, student, { params: { id: attemptId }, body: {} });
  }
  const own = await send('listOwnAttempts', 200, student, {
    params: { activityId },
    query: { pageSize: '1' },
  });
  check(own.total === 4 && own.latestAttemptId === lastAttempt, 'latest attempt default');
  await send('listTeacherAttempts', 200, teacher, {
    params: { classroomId },
    query: { studentId: text(studentUser.id), activityId, attemptId: firstAttempt },
  });
  const progress = await send('getActivityProgress', 200, teacher, {
    params: { activityId },
    query: { pageSize: '1', category: 'NO_SUBMISSION' },
  });
  check(
    body(body(progress.indicators).counts).eligible === 2 &&
      body(body(progress.indicators).counts).submitted === 1,
    'declared indicator universe',
  );
  check(progress.total === 1, 'no submission roster');
  await send('getActivityProgress', 404, other, { params: { activityId } });
  await send('revokeEnrollment', 204, teacher, {
    params: { classroomId, studentId: text(studentUser.id) },
  });
  await send('getAttemptResults', 404, student, { params: { id: firstAttempt } });
  await send('enrollStudent', 201, teacher, { params: { classroomId }, body: { email } });
  await send('getAttemptResults', 200, student, { params: { id: firstAttempt } });
  await send('closeActivity', 200, teacher, { params: { id: activityId }, body: {} });
  await send('registerAttempt', 409, student, {
    params: { activityId },
    body: { requestId: randomUUID(), sourceCode: 'print(1)' },
  });
  await send('getAttemptResults', 200, student, { params: { id: firstAttempt } });
  const practiceInput = { sourceCode: 'print(2 + 3)', expectedOutput: '5\n' };
  await send('createPracticeExecution', 401, {}, { body: practiceInput });
  const practice = await send('createPracticeExecution', 202, student, { body: practiceInput });
  // Still QUEUED until someone reads it: the second request meets the one-in-flight quota.
  const practiceBusy = await send('createPracticeExecution', 429, student, { body: practiceInput });
  check(typeof practiceBusy.retryAfterSeconds === 'number', 'practice retry hint');
  await send('getPracticeExecution', 404, peer, { params: { id: text(practice.id) } });
  let practiceResult: Record<string, unknown> = practice;
  const practiceDeadline = Date.now() + 30000;
  while (practiceResult.state !== 'COMPLETED' && Date.now() < practiceDeadline) {
    practiceResult = await send('getPracticeExecution', 200, student, {
      params: { id: text(practice.id) },
    });
    if (practiceResult.state !== 'COMPLETED') await pause(600);
  }
  check(
    practiceResult.state === 'COMPLETED' && body(body(practiceResult.result).status).id === 3,
    'owned practice independent from attempts',
  );
  // U01: a wrong current password is 403 and keeps the session; a change ends
  // the account's other sessions and rotates this one (send() adopts it).
  const changedPassword = password + '-changed';
  const studentElsewhere = await login({ email, password });
  const mismatch = await send('changePassword', 403, student, {
    body: { currentPassword: 'wrong-' + password, newPassword: changedPassword },
  });
  check(mismatch.error === 'CURRENT_PASSWORD_MISMATCH', 'password mismatch code');
  await send('changePassword', 200, student, {
    body: { currentPassword: password, newPassword: changedPassword },
  });
  await send('getSession', 401, studentElsewhere);
  await send('getSession', 200, student);
  await send('logout', 204, student);
  await send('getSession', 401, student);
  return {
    passed: true,
    operationsCovered: covered.size,
    httpRequests: requests,
    educationalAttempts: specifications.length,
    expectedEngineExecutions: 9,
    expectedPublicCases,
    retainedAfterRestart: true,
    privateFeedbackProtected: true,
    writesRetried: false,
  };
}
