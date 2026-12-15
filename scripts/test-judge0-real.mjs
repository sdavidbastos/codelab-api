import 'reflect-metadata';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { ConfigService } from '@nestjs/config';
import { Judge0HttpAdapter } from '../dist/integrations/judge0/judge0-http.adapter.js';

// Explicit opt-in integration check: creates six small synthetic executions in
// the real engine. It never connects to the educational PostgreSQL database.
let stage = 'configuration';
let caseStates = [];
try {
  const url = new URL(process.env.CODELAB_JUDGE0_REAL_URL);
  assert(
    ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === '/',
  );
  const token = process.env.CODELAB_JUDGE0_REAL_AUTH_TOKEN;
  const header = process.env.CODELAB_JUDGE0_REAL_AUTH_HEADER ?? 'X-Auth-Token';
  assert(!token || !/[\r\n]/.test(token));
  assert(/^X-[A-Za-z0-9-]{1,60}$/.test(header));
  const judge = new Judge0HttpAdapter(
    new ConfigService({
      JUDGE0_URL: url.origin,
      JUDGE0_AUTH_TOKEN: token,
      JUDGE0_AUTH_HEADER: header,
    }),
  );
  stage = 'metadata';
  const version = await judge.version();
  const languageId = await judge.pythonLanguageId();
  const limits = { cpuTimeLimitSeconds: 1, wallTimeLimitSeconds: 3, memoryLimitKb: 65536 };
  const fixtures = [
    {
      id: 'utf8',
      sourceCode: 'print(input())',
      stdin: 'ação 👩🏽‍💻\n',
      expectedOutput: 'ação 👩🏽‍💻\n',
      verdict: 3,
    },
    { id: 'wrong-answer', sourceCode: 'print(7)', stdin: '', expectedOutput: '8\n', verdict: 4 },
    { id: 'empty-output', sourceCode: 'pass', stdin: '', expectedOutput: '', verdict: 3 },
    {
      id: 'runtime-error',
      sourceCode: 'raise SystemExit(1)',
      stdin: '',
      expectedOutput: '',
      verdict: 11,
    },
    { id: 'cpu-limit', sourceCode: 'while True: pass', stdin: '', expectedOutput: '', verdict: 5 },
  ];
  stage = 'batch-dispatch';
  const dispatched = await judge.submitBatch([
    ...fixtures.map(({ id, sourceCode, stdin, expectedOutput }) => ({
      id,
      submission: { sourceCode, stdin, expectedOutput, languageId, limits },
    })),
    {
      id: 'invalid-language',
      submission: { sourceCode: 'pass', stdin: '', languageId: 2147483647 },
    },
  ]);
  assert.equal(dispatched.at(-1).outcome.kind, 'rejected');
  const accepted = dispatched
    .slice(0, -1)
    .map((item) => {
      assert.equal(item.outcome.kind, 'submitted');
      return { id: item.id, token: item.outcome.token };
    })
    .reverse();
  stage = 'batch-consultation';
  let batchResults;
  const deadline = Date.now() + 30000;
  do {
    batchResults = await judge.pollBatch(accepted);
    caseStates = batchResults.map((item) => ({
      id: item.id,
      kind: item.outcome.kind,
      ...(item.outcome.kind === 'completed'
        ? {
            statusId: item.outcome.result.status.id,
            stdoutEmpty: item.outcome.result.stdout === '',
            stdoutNull: item.outcome.result.stdout === null,
          }
        : {}),
    }));
    assert(!batchResults.some((item) => item.outcome.kind === 'error'));
    if (batchResults.every((item) => item.outcome.kind === 'completed')) break;
    await pause(250);
  } while (Date.now() < deadline);
  const expected = new Map(fixtures.map((item) => [item.id, item]));
  for (const item of batchResults) {
    assert.equal(item.outcome.kind, 'completed');
    assert.equal(item.outcome.result.status.id, expected.get(item.id).verdict);
    if (item.id === 'utf8')
      assert.equal(item.outcome.result.stdout, expected.get(item.id).expectedOutput);
    if (item.id === 'empty-output') assert([null, ''].includes(item.outcome.result.stdout));
  }
  stage = 'single-dispatch';
  const single = await judge.submit({
    languageId,
    sourceCode: 'print("B10 single")',
    stdin: '',
    expectedOutput: 'B10 single\n',
  });
  assert.equal(single.kind, 'submitted');
  stage = 'single-consultation';
  let singleResult;
  const singleDeadline = Date.now() + 30000;
  do {
    singleResult = await judge.poll(single.token);
    if (singleResult.kind === 'completed' || singleResult.kind === 'error') break;
    await pause(250);
  } while (Date.now() < singleDeadline);
  assert.equal(singleResult.kind, 'completed');
  assert.equal(singleResult.result.status.id, 3);
  assert.equal(singleResult.result.stdout, 'B10 single\n');
  console.log(
    JSON.stringify({
      check: 'B10 real Judge0 HTTP adapter',
      version,
      pythonLanguageDiscovered: true,
      passed: true,
      syntheticExecutions: fixtures.length + 1,
      rejectedItems: 1,
      batchVerdicts: [3, 4, 3, 11, 5],
      singleVerdict: 3,
      educationalDatabaseUsed: false,
      writesRetried: false,
    }),
  );
} catch {
  // Do not print tokens, URLs, source, private engine bodies or diagnostics.
  console.error(
    JSON.stringify({
      check: 'B10 real Judge0 HTTP adapter',
      passed: false,
      stage,
      caseStates,
      writesRetried: false,
    }),
  );
  process.exitCode = 1;
}
