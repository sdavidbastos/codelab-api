import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Judge0Port } from './judge0.port.js';
import type { DispatchResult, PollResult, TrustedSubmission } from './judge0.port.js';

export const EXECUTION_LIMITS = Object.freeze({
  cpu_time_limit: 2, wall_time_limit: 5, memory_limit: 128000,
  max_file_size: 1024, max_processes_and_or_threads: 20,
  number_of_runs: 1, enable_network: false,
});
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const DESCRIPTIONS: Record<number, string> = {
  3: 'Accepted', 4: 'Wrong Answer', 5: 'Time Limit Exceeded', 6: 'Compilation Error',
  7: 'Runtime Error (SIGSEGV)', 8: 'Runtime Error (SIGXFSZ)', 9: 'Runtime Error (SIGFPE)',
  10: 'Runtime Error (SIGABRT)', 11: 'Runtime Error (NZEC)', 12: 'Runtime Error (Other)',
  14: 'Exec Format Error',
};
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function decode(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error('Invalid encoded output');
  const compact = value.replace(/[\r\n\t ]/g, '');
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(compact)) throw new Error('Invalid Base64');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.from(compact, 'base64'));
}

@Injectable()
export class Judge0HttpAdapter extends Judge0Port {
  constructor(private readonly config: ConfigService) { super(); }

  private async request(path: string, method: 'GET' | 'POST', body?: unknown): Promise<{ status: number; body: unknown }> {
    const base = this.config.get<string>('JUDGE0_URL');
    if (!base) throw new ServiceUnavailableException('Executor indisponível.');
    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = this.config.get<string>('JUDGE0_AUTH_TOKEN');
    if (token) headers[this.config.get<string>('JUDGE0_AUTH_HEADER') ?? 'X-Auth-Token'] = token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${base}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!response.body) throw new Error('Missing executor response');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2 * 1024 * 1024) throw new Error('Executor response too large');
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => undefined); }
    let parsed: unknown;
    try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown; }
    catch { parsed = null; }
    return { status: response.status, body: parsed };
  }

  async pythonLanguageId(): Promise<number> {
    try {
      const response = await this.request('/languages', 'GET');
      if (response.status !== 200 || !Array.isArray(response.body)) throw new Error();
      const language: unknown = response.body.find((item: unknown) => record(item) &&
        typeof item.name === 'string' && /^Python \(3\./.test(item.name) &&
        typeof item.id === 'number' && Number.isSafeInteger(item.id) && item.id > 0);
      if (!record(language) || typeof language.id !== 'number') throw new Error();
      return language.id;
    } catch { throw new ServiceUnavailableException('Executor Python 3 indisponível.'); }
  }

  async submit(input: TrustedSubmission): Promise<DispatchResult> {
    try {
      const payload = {
        source_code: Buffer.from(input.sourceCode, 'utf8').toString('base64'),
        stdin: Buffer.from(input.stdin, 'utf8').toString('base64'),
        ...(input.expectedOutput === undefined ? {} : { expected_output: Buffer.from(input.expectedOutput, 'utf8').toString('base64') }),
        language_id: input.languageId, ...EXECUTION_LIMITS,
      };
      const response = await this.request('/submissions?base64_encoded=true&wait=false', 'POST', payload);
      if (response.status === 201 && record(response.body) && typeof response.body.token === 'string' && UUID.test(response.body.token)) {
        return { kind: 'submitted', token: response.body.token };
      }
      if ([400, 401, 403, 404, 413, 422, 429].includes(response.status)) return { kind: 'rejected' };
      return { kind: 'uncertain' };
    } catch { return { kind: 'uncertain' }; }
  }

  async poll(token: string): Promise<PollResult> {
    try {
      if (!UUID.test(token)) throw new Error();
      const response = await this.request(`/submissions/${token}?base64_encoded=true&fields=status,stdout,stderr,compile_output,time,memory`, 'GET');
      if (response.status !== 200 || !record(response.body)) throw new Error();
      const body = response.body;
      if (!record(body.status) || typeof body.status.id !== 'number') throw new Error();
      const id = body.status.id;
      if (id === 1) return { kind: 'queued' };
      if (id === 2) return { kind: 'running' };
      if (!Number.isInteger(id) || !Object.hasOwn(DESCRIPTIONS, id)) return { kind: 'error' };
      const stdout = decode(body.stdout); const stderr = decode(body.stderr); const compileOutput = decode(body.compile_output);
      if (body.time !== null && (typeof body.time !== 'string' || !/^\d+(\.\d+)?$/.test(body.time))) throw new Error();
      if (body.memory !== null && (typeof body.memory !== 'number' || !Number.isSafeInteger(body.memory) || body.memory < 0)) throw new Error();
      const outputTruncated = [stdout, stderr, compileOutput].some(value => value !== null && value.length > 65536);
      return { kind: 'completed', result: {
        status: { id, description: DESCRIPTIONS[id] }, stdout: stdout?.slice(0, 65536) ?? null,
        stderr: stderr?.slice(0, 65536) ?? null, compileOutput: compileOutput?.slice(0, 65536) ?? null,
        time: body.time, memory: body.memory, outputTruncated,
      } };
    } catch { throw new ServiceUnavailableException('Não foi possível consultar o executor. Tente consultar novamente.'); }
  }
}
