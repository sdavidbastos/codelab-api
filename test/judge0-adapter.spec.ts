import { ConfigService } from '@nestjs/config';
import {
  Judge0HttpAdapter,
  EXECUTION_LIMITS,
} from '../src/integrations/judge0/judge0-http.adapter.js';
import { sampleResult, startJudge0Stub } from './helpers/judge0-stub.js';

describe('Judge0 HTTP adapter (local simulated executor)', () => {
  let stub: Awaited<ReturnType<typeof startJudge0Stub>>;
  let adapter: Judge0HttpAdapter;
  beforeAll(async () => {
    stub = await startJudge0Stub();
  });
  beforeEach(() => {
    Object.assign(stub.state, {
      dispatch: 'success',
      languageBody: undefined,
      pollBody: undefined,
      pollStatus: 200,
      posts: [],
      requests: [],
      customPoll: undefined,
    });
    const config = new ConfigService({
      JUDGE0_URL: stub.url,
      JUDGE0_AUTH_TOKEN: 'synthetic-secret',
      JUDGE0_AUTH_HEADER: 'X-Auth-Token',
    });
    adapter = new Judge0HttpAdapter(config);
  });
  afterAll(async () => {
    await stub.close();
  });
  const sourceCode = 'print("olá 👩🏽‍💻")';

  it('discovers Python 3 from the engine without assuming ID 71', async () => {
    expect(await adapter.pythonLanguageId()).toBe(777);
  });
  it('sends Base64/UTF-8, fixed limits and wait=false, preserving empty expected output', async () => {
    expect(
      (await adapter.submit({ sourceCode, stdin: 'ação\n', expectedOutput: '', languageId: 777 }))
        .kind,
    ).toBe('submitted');
    expect(stub.state.posts[0]).toEqual({
      source_code: Buffer.from(sourceCode).toString('base64'),
      stdin: Buffer.from('ação\n').toString('base64'),
      expected_output: '',
      language_id: 777,
      ...EXECUTION_LIMITS,
    });
    expect(stub.state.requests[0]).toMatchObject({ method: 'POST', auth: 'synthetic-secret' });
    expect(stub.state.requests[0].url).toBe('/submissions?base64_encoded=true&wait=false');
  });
  it('does not invent expected output when it is omitted', async () => {
    await adapter.submit({ sourceCode, stdin: '', languageId: 777 });
    expect(stub.state.posts[0]).not.toHaveProperty('expected_output');
  });
  it.each(['disconnect', 'missing-token', 'server-error'] as const)(
    'preserves uncertain POST outcome: %s (no retry)',
    async (dispatch) => {
      stub.state.dispatch = dispatch;
      expect(await adapter.submit({ sourceCode, stdin: '', languageId: 777 })).toEqual({
        kind: 'uncertain',
      });
      expect(stub.state.posts).toHaveLength(1);
    },
  );
  it('identifies definite rejection without returning raw executor errors', async () => {
    stub.state.dispatch = 'reject';
    expect(await adapter.submit({ sourceCode, stdin: '', languageId: 777 })).toEqual({
      kind: 'rejected',
    });
  });
  it('bounds a hanging POST and keeps acceptance uncertain without resending', async () => {
    stub.state.dispatch = 'hang';
    const start = Date.now();
    expect(await adapter.submit({ sourceCode, stdin: '', languageId: 777 })).toEqual({
      kind: 'uncertain',
    });
    expect(Date.now() - start).toBeLessThan(8000);
    expect(stub.state.posts).toHaveLength(1);
  }, 10000);
  it('decodes wrapped Base64, selects public fields and controls the description', async () => {
    expect(await adapter.poll('a0000000-0000-4000-8000-000000000001')).toEqual({
      kind: 'completed',
      result: {
        status: { id: 3, description: 'Accepted' },
        stdout: 'olá 👩🏽‍💻\n',
        stderr: null,
        compileOutput: null,
        time: '0.012',
        memory: 3476,
        outputTruncated: false,
      },
    });
    expect(stub.state.requests[0].url).toContain(
      'fields=status,stdout,stderr,compile_output,time,memory',
    );
  });
  it.each([
    [1, 'queued'],
    [2, 'running'],
  ] as const)('handles pending status %s', async (id, kind) => {
    stub.state.pollBody = { status: { id } };
    expect(await adapter.poll('a0000000-0000-4000-8000-000000000001')).toEqual({ kind });
  });
  it.each([4, 5, 6, 11, 14])('preserves program verdict %s', async (id) => {
    stub.state.pollBody = sampleResult(id);
    const polled = await adapter.poll('a0000000-0000-4000-8000-000000000001');
    expect(polled.kind).toBe('completed');
    if (polled.kind === 'completed') expect(polled.result.status.id).toBe(id);
  });
  it.each([13, 99])('does not turn operational/unknown status %s into acceptance', async (id) => {
    stub.state.pollBody = sampleResult(id);
    expect(await adapter.poll('a0000000-0000-4000-8000-000000000001')).toEqual({ kind: 'error' });
  });
  it('rejects malformed encoded output without returning executor details', async () => {
    stub.state.pollBody = { ...sampleResult(), stdout: 'not base64' };
    await expect(adapter.poll('a0000000-0000-4000-8000-000000000001')).rejects.toThrow(
      'Não foi possível consultar',
    );
  });
  it('bounds public output and reports truncation', async () => {
    stub.state.pollBody = {
      ...sampleResult(),
      stdout: Buffer.from('a'.repeat(70000)).toString('base64'),
    };
    const polled = await adapter.poll('a0000000-0000-4000-8000-000000000001');
    expect(polled.kind).toBe('completed');
    if (polled.kind === 'completed') {
      expect(polled.result.stdout).toHaveLength(65536);
      expect(polled.result.outputTruncated).toBe(true);
    }
  });
  it('rejects an unexpected language response', async () => {
    stub.state.languageBody = [{ id: 70, name: 'Python (2.7.17)' }];
    await expect(adapter.pythonLanguageId()).rejects.toThrow('Executor Python 3 indisponível');
  });
  it('fails cleanly when the engine is unconfigured', async () => {
    const config = new ConfigService({ JUDGE0_URL: null, JUDGE0_AUTH_TOKEN: null });
    await expect(new Judge0HttpAdapter(config).pythonLanguageId()).rejects.toThrow(
      'Executor Python 3 indisponível',
    );
    expect(stub.state.requests).toHaveLength(0);
  });
});
