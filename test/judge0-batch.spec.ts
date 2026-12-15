import { ConfigService } from '@nestjs/config';
import {
  Judge0HttpAdapter,
  EXECUTION_LIMITS,
} from '../src/integrations/judge0/judge0-http.adapter.js';
import type { BatchSubmission, BatchToken } from '../src/integrations/judge0/judge0.port.js';
import { sampleResult, startJudge0Stub } from './helpers/judge0-stub.js';

const tokens = [1, 2, 3, 4].map((n) => `b0000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
const submissions = (): BatchSubmission[] => [
  {
    id: 'public-case',
    submission: {
      sourceCode: 'print(input()) # ação 👩🏽‍💻',
      stdin: 'João\n',
      expectedOutput: 'João\n',
      languageId: 777,
      limits: { cpuTimeLimitSeconds: 1, wallTimeLimitSeconds: 3, memoryLimitKb: 65536 },
    },
  },
  {
    id: 'hidden-case',
    submission: { sourceCode: 'pass', stdin: '', expectedOutput: '', languageId: 777 },
  },
  { id: 'other-case', submission: { sourceCode: 'pass', stdin: '', languageId: 777 } },
];
const query = (): BatchToken[] =>
  submissions().map((item, index) => ({ id: item.id, token: tokens[index] }));
const result = (index: number, status = 3) => ({ token: tokens[index], ...sampleResult(status) });

describe('B10 Judge0 batches (real HTTP to synthetic local executor)', () => {
  let stub: Awaited<ReturnType<typeof startJudge0Stub>>;
  let adapter: Judge0HttpAdapter;
  beforeAll(async () => {
    stub = await startJudge0Stub();
  });
  beforeEach(() => {
    Object.assign(stub.state, {
      posts: [],
      requests: [],
      tokens: [],
      versionBody: '1.13.1',
      versionStatus: 200,
      batchDispatchStatus: 201,
      batchDispatchBody: tokens.slice(0, 3).map((token) => ({ token })),
      batchPollStatus: 200,
      batchPollBody: { submissions: [result(0), result(1), result(2)] },
      customBatchDispatch: undefined,
      customBatchPoll: undefined,
    });
    adapter = new Judge0HttpAdapter(
      new ConfigService({ JUDGE0_URL: stub.url, JUDGE0_AUTH_TOKEN: 'synthetic-secret' }),
    );
  });
  afterAll(async () => {
    await stub.close();
  });

  it('reads /version as plain text rather than JSON', async () => {
    stub.state.versionBody = '1.13.1-tcc\n';
    expect(await adapter.version()).toBe('1.13.1-tcc');
    expect(stub.state.requests).toEqual([
      { method: 'GET', url: '/version', auth: 'synthetic-secret' },
    ]);
  });
  it.each(['', '{"version":"1"}', '<html>error</html>', '1\nprivate', '1'.repeat(129)])(
    'rejects malformed version text without exposing it',
    async (body) => {
      stub.state.versionBody = body;
      await expect(adapter.version()).rejects.toThrow('Não foi possível consultar a versão');
    },
  );
  it('sanitizes a failed metadata request', async () => {
    stub.state.versionStatus = 503;
    stub.state.versionBody = 'private executor details';
    await expect(adapter.version()).rejects.toThrow('Não foi possível consultar a versão');
  });
  it('preserves per-item identity, UTF-8, blank/omitted expected output, snapshot limits and fixed sandbox options', async () => {
    const items = submissions();
    // Extra runtime input cannot override whitelisted sandbox configuration.
    Object.assign(items[0].submission, {
      enable_network: true,
      callback_url: 'https://invalid.example',
      cpu_time_limit: 9,
    });
    expect(await adapter.submitBatch(items)).toEqual(
      items.map((item, i) => ({ id: item.id, outcome: { kind: 'submitted', token: tokens[i] } })),
    );
    const payloads = stub.state.posts[0].submissions as Record<string, unknown>[];
    expect(payloads[0]).toEqual({
      ...EXECUTION_LIMITS,
      cpu_time_limit: 1,
      wall_time_limit: 3,
      memory_limit: 65536,
      source_code: Buffer.from(items[0].submission.sourceCode).toString('base64'),
      stdin: Buffer.from('João\n').toString('base64'),
      expected_output: Buffer.from('João\n').toString('base64'),
      language_id: 777,
    });
    expect(payloads[1]).toHaveProperty('expected_output', '');
    expect(payloads[2]).not.toHaveProperty('expected_output');
    expect(payloads[1]).toMatchObject(EXECUTION_LIMITS);
    expect(stub.state.requests).toEqual([
      {
        method: 'POST',
        url: '/submissions/batch?base64_encoded=true&wait=false',
        auth: 'synthetic-secret',
      },
    ]);
    expect(JSON.stringify(stub.state.posts)).not.toContain('hidden-case');
  });
  it('retains successful tokens alongside validation rejection and an unknown item', async () => {
    stub.state.batchDispatchBody = [
      { token: tokens[0] },
      { language_id: ['private validation details'] },
      { error: 'unknown private response' },
    ];
    expect(await adapter.submitBatch(submissions())).toEqual([
      { id: 'public-case', outcome: { kind: 'submitted', token: tokens[0] } },
      { id: 'hidden-case', outcome: { kind: 'rejected' } },
      { id: 'other-case', outcome: { kind: 'uncertain' } },
    ]);
    expect(stub.state.posts).toHaveLength(1);
  });
  it('recognizes the fork 422 array when every item is invalid', async () => {
    stub.state.batchDispatchStatus = 422;
    stub.state.batchDispatchBody = submissions().map(() => ({ memory_limit: ['invalid'] }));
    expect((await adapter.submitBatch(submissions())).map((item) => item.outcome)).toEqual(
      Array(3).fill({ kind: 'rejected' }),
    );
  });
  it.each([
    [],
    [{ token: tokens[0] }],
    [...tokens.map((token) => ({ token })), { token: tokens[0] }],
    {},
    null,
  ])('does not guess index association after a malformed/truncated response: %j', async (body) => {
    stub.state.batchDispatchBody = body;
    expect((await adapter.submitBatch(submissions())).map((item) => item.outcome)).toEqual(
      Array(3).fill({ kind: 'uncertain' }),
    );
    expect(stub.state.posts).toHaveLength(1);
  });
  it('quarantines duplicated tokens including case variants, preserving unrelated acceptance', async () => {
    stub.state.batchDispatchBody = [
      { token: tokens[0] },
      { token: tokens[0].toUpperCase() },
      { token: tokens[2] },
    ];
    expect((await adapter.submitBatch(submissions())).map((item) => item.outcome)).toEqual([
      { kind: 'uncertain' },
      { kind: 'uncertain' },
      { kind: 'submitted', token: tokens[2] },
    ]);
  });
  it.each([
    {},
    { token: 'invalid' },
    { token: tokens[0], language_id: ['error'] },
    { language_id: [] },
    { unknown: ['private'] },
  ])('keeps unrecognized acceptance/rejection uncertain: %j', async (item) => {
    stub.state.batchDispatchBody = [item, { token: tokens[1] }, { token: tokens[2] }];
    expect((await adapter.submitBatch(submissions()))[0].outcome).toEqual({ kind: 'uncertain' });
  });
  it.each([400, 401, 403, 404, 413, 429])(
    'recognizes whole-request pre-acceptance rejection %s',
    async (status) => {
      stub.state.batchDispatchStatus = status;
      expect(
        (await adapter.submitBatch(submissions())).every(
          (item) => item.outcome.kind === 'rejected',
        ),
      ).toBe(true);
    },
  );
  it.each([200, 302, 500, 503])(
    'does not retry or fall back to single submissions after ambiguous HTTP %s',
    async (status) => {
      stub.state.batchDispatchStatus = status;
      expect(
        (await adapter.submitBatch(submissions())).every(
          (item) => item.outcome.kind === 'uncertain',
        ),
      ).toBe(true);
      expect(stub.state.requests).toHaveLength(1);
    },
  );
  it('keeps missing configuration uncertain without a request', async () => {
    const unconfigured = new Judge0HttpAdapter(new ConfigService({}));
    expect(
      (await unconfigured.submitBatch(submissions())).every(
        (item) => item.outcome.kind === 'uncertain',
      ),
    ).toBe(true);
    expect(stub.state.requests).toHaveLength(0);
  });
  it('does not resend a disconnected batch', async () => {
    stub.state.customBatchDispatch = (res) => res.destroy();
    expect(
      (await adapter.submitBatch(submissions())).every((item) => item.outcome.kind === 'uncertain'),
    ).toBe(true);
    expect(stub.state.posts).toHaveLength(1);
  });
  it('bounds a batch POST timeout, including no retry/fallback', async () => {
    stub.state.customBatchDispatch = () => undefined;
    expect(
      (await adapter.submitBatch(submissions())).every((item) => item.outcome.kind === 'uncertain'),
    ).toBe(true);
    expect(stub.state.posts).toHaveLength(1);
  }, 10000);
  it('bounds the response body and marks oversized batch acceptance uncertain', async () => {
    stub.state.customBatchDispatch = (res) => res.end(' '.repeat(2 * 1024 * 1024 + 1));
    expect(
      (await adapter.submitBatch(submissions())).every((item) => item.outcome.kind === 'uncertain'),
    ).toBe(true);
    expect(stub.state.posts).toHaveLength(1);
  });
  it('captures dispatch identity before waiting for HTTP', async () => {
    const items = submissions();
    const response = adapter.submitBatch(items);
    items.reverse();
    items[0].id = 'changed';
    expect((await response).map((item) => item.id)).toEqual([
      'public-case',
      'hidden-case',
      'other-case',
    ]);
  });
  it.each(
    [
      [],
      Array.from({ length: 21 }, (_, i) => ({ ...submissions()[0], id: String(i) })),
      [submissions()[0], submissions()[0]],
      [{ ...submissions()[0], id: '' }],
      [{ ...submissions()[0], submission: { ...submissions()[0].submission, languageId: 0 } }],
      [
        {
          ...submissions()[0],
          submission: { ...submissions()[0].submission, sourceCode: '\ud800' },
        },
      ],
    ].map((items) => ({ items })),
  )('rejects invalid trusted batches before any HTTP', async ({ items }) => {
    await expect(adapter.submitBatch(items)).rejects.toThrow('Invalid executor batch');
    expect(stub.state.requests).toHaveLength(0);
  });
  it.each([
    { cpuTimeLimitSeconds: 3, wallTimeLimitSeconds: 5, memoryLimitKb: 128000 },
    { cpuTimeLimitSeconds: 2, wallTimeLimitSeconds: 1, memoryLimitKb: 128000 },
    { cpuTimeLimitSeconds: 1, wallTimeLimitSeconds: 3, memoryLimitKb: 16383 },
    { cpuTimeLimitSeconds: 1.5, wallTimeLimitSeconds: 3, memoryLimitKb: 65536 },
  ])('rejects unsafe version limits without posting: %j', async (limits) => {
    const items = submissions();
    items[0].submission.limits = limits;
    await expect(adapter.submitBatch(items)).rejects.toThrow('Invalid executor batch');
    expect(stub.state.requests).toHaveLength(0);
  });
  it('allows the maximum battery of twenty cases in one POST', async () => {
    const items = Array.from({ length: 20 }, (_, index) => ({
      ...submissions()[0],
      id: String(index),
    }));
    stub.state.batchDispatchBody = items.map((_, index) => ({
      token: `c0000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    }));
    expect(
      (await adapter.submitBatch(items)).filter((item) => item.outcome.kind === 'submitted'),
    ).toHaveLength(20);
    expect(stub.state.posts).toHaveLength(1);
  });
  it('associates reordered results by token, ignoring raw engine metadata', async () => {
    stub.state.batchPollBody = {
      submissions: [
        result(2, 4),
        { ...result(0), source_code: 'private source', message: 'private raw message' },
        { ...result(1), status: { id: 2 } },
      ],
    };
    const results = await adapter.pollBatch(query());
    expect(results.map((item) => item.outcome.kind)).toEqual(['completed', 'running', 'completed']);
    expect(results[2].outcome).toMatchObject({
      result: { status: { id: 4, description: 'Wrong Answer' } },
    });
    expect(JSON.stringify(results)).not.toContain('private');
    expect(results[0].outcome).toMatchObject({ result: { stdout: 'olá 👩🏽‍💻\n' } });
    const url = new URL(stub.url + stub.state.requests[0].url);
    expect(url.searchParams.get('tokens')).toBe(tokens.slice(0, 3).join(','));
    expect(url.searchParams.get('fields')).toBe(
      'token,status,stdout,stderr,compile_output,time,memory',
    );
    expect(url.searchParams.get('base64_encoded')).toBe('true');
    expect(stub.state.posts).toHaveLength(0);
  });
  it('keeps missing/null/foreign tokens unavailable while retaining valid results', async () => {
    stub.state.batchPollBody = { submissions: [null, result(3), result(1)] };
    expect((await adapter.pollBatch(query())).map((item) => item.outcome.kind)).toEqual([
      'unavailable',
      'completed',
      'unavailable',
    ]);
  });
  it('quarantines duplicate response tokens rather than choosing one by order', async () => {
    stub.state.batchPollBody = {
      submissions: [
        result(0),
        { ...result(0), token: tokens[0].toUpperCase() },
        result(1),
        result(2),
      ],
    };
    expect((await adapter.pollBatch(query())).map((item) => item.outcome.kind)).toEqual([
      'unavailable',
      'completed',
      'completed',
    ]);
  });
  it.each([
    { stdout: '!!!' },
    { stdout: Buffer.from([0xff]).toString('base64') },
    { stdout: 'Zh==' },
    { memory: -1 },
    { time: 'NaN' },
    { time: '9'.repeat(400) },
    { status: { id: '3' } },
  ])('isolates invalid result data to its token: %j', async (invalid) => {
    stub.state.batchPollBody = {
      submissions: [{ ...result(0), ...invalid }, result(1), result(2)],
    };
    expect((await adapter.pollBatch(query())).map((item) => item.outcome.kind)).toEqual([
      'unavailable',
      'completed',
      'completed',
    ]);
  });
  it('does not treat pending, engine failure or an unknown verdict as acceptance', async () => {
    stub.state.batchPollBody = {
      submissions: [{ token: tokens[0], status: { id: 1 } }, result(1, 13), result(2, 99)],
    };
    expect((await adapter.pollBatch(query())).map((item) => item.outcome)).toEqual([
      { kind: 'queued' },
      { kind: 'error' },
      { kind: 'error' },
    ]);
  });
  it('preserves empty and null stdout separately while honoring the engine verdict', async () => {
    stub.state.batchPollBody = {
      submissions: [{ ...result(0), stdout: '' }, { ...result(1), stdout: null }, result(2)],
    };
    const polled = await adapter.pollBatch(query());
    expect(polled[0].outcome).toMatchObject({
      kind: 'completed',
      result: { stdout: '', status: { id: 3 } },
    });
    expect(polled[1].outcome).toMatchObject({
      kind: 'completed',
      result: { stdout: null, status: { id: 3 } },
    });
  });
  it('retains explicitly truncated output without treating it as a hidden-case projection', async () => {
    stub.state.batchPollBody = {
      submissions: [
        { ...result(0), stdout: Buffer.from('x'.repeat(70000)).toString('base64') },
        result(1),
        result(2),
      ],
    };
    const polled = await adapter.pollBatch(query());
    expect(polled[0].outcome).toMatchObject({
      kind: 'completed',
      result: { outputTruncated: true },
    });
    if (polled[0].outcome.kind === 'completed')
      expect(polled[0].outcome.result.stdout).toHaveLength(65536);
  });
  it.each([[], { submissions: null }, { error: 'private message' }])(
    'keeps a malformed read envelope unavailable: %j',
    async (body) => {
      stub.state.batchPollBody = body;
      expect(
        (await adapter.pollBatch(query())).every((item) => item.outcome.kind === 'unavailable'),
      ).toBe(true);
      expect(stub.state.posts).toHaveLength(0);
    },
  );
  it.each([404, 429, 500, 503])(
    'keeps HTTP read failure %s unavailable, with no retry in the adapter',
    async (status) => {
      stub.state.batchPollStatus = status;
      expect(
        (await adapter.pollBatch(query())).every((item) => item.outcome.kind === 'unavailable'),
      ).toBe(true);
      expect(stub.state.requests).toHaveLength(1);
    },
  );
  it('bounds a read that stalls after sending headers', async () => {
    stub.state.customBatchPoll = (res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.write('{');
    };
    expect(
      (await adapter.pollBatch(query())).every((item) => item.outcome.kind === 'unavailable'),
    ).toBe(true);
    expect(stub.state.requests).toHaveLength(1);
  }, 10000);
  it('reconciles a temporary read failure using GET only and the same original identities', async () => {
    stub.state.batchPollStatus = 503;
    const items = query();
    const first = await adapter.pollBatch(items);
    expect(first.every((item) => item.outcome.kind === 'unavailable')).toBe(true);
    stub.state.batchPollStatus = 200;
    const second = await adapter.pollBatch(items);
    expect(second.every((item) => item.outcome.kind === 'completed')).toBe(true);
    expect(second.map((item) => item.id)).toEqual(first.map((item) => item.id));
    expect(stub.state.posts).toHaveLength(0);
  });
  it('captures requested identities/tokens before awaiting the result', async () => {
    const items = query();
    const pending = adapter.pollBatch(items);
    items.reverse();
    items[0].id = 'changed';
    expect((await pending).map((item) => item.id)).toEqual([
      'public-case',
      'hidden-case',
      'other-case',
    ]);
  });
  it.each(
    [
      [],
      [query()[0], query()[0]],
      [{ id: 'a', token: 'invalid' }],
      [
        { id: 'a', token: tokens[0] },
        { id: 'b', token: tokens[0].toUpperCase() },
      ],
    ].map((items) => ({ items })),
  )('rejects ambiguous/invalid read input before HTTP', async ({ items }) => {
    await expect(adapter.pollBatch(items)).rejects.toThrow('Invalid executor batch');
    expect(stub.state.requests).toHaveLength(0);
  });
});
