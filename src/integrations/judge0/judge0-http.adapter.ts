import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Judge0Port } from './judge0.port.js';
import type {
  BatchDispatchResult,
  BatchPollResult,
  BatchSubmission,
  BatchToken,
  DispatchResult,
  PollResult,
  TrustedSubmission,
} from './judge0.port.js';
import {
  assertBatch,
  isToken,
  pollResult,
  record,
  submissionPayload,
  validSubmission,
  validationErrors,
} from './judge0-codec.js';
export { EXECUTION_LIMITS, MAX_BATCH_SIZE } from './judge0-codec.js';

const RESULT_FIELDS = 'status,stdout,stderr,compile_output,time,memory';
const REJECTED_REQUEST = [400, 401, 403, 404, 413, 429];

@Injectable()
export class Judge0HttpAdapter extends Judge0Port {
  constructor(private readonly config: ConfigService) {
    super();
  }

  private async request(
    path: string,
    method: 'GET' | 'POST',
    body?: unknown,
    format: 'json' | 'text' = 'json',
  ): Promise<{ status: number; body: unknown }> {
    const base = this.config.get<string>('JUDGE0_URL');
    if (!base) throw new ServiceUnavailableException('Executor indisponível.');
    const headers: Record<string, string> = {
      Accept: format === 'text' ? 'text/plain' : 'application/json',
    };
    const token = this.config.get<string>('JUDGE0_AUTH_TOKEN');
    if (token) headers[this.config.get<string>('JUDGE0_AUTH_HEADER') ?? 'X-Auth-Token'] = token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.body) throw new Error('Missing executor response');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2 * 1024 * 1024) throw new Error('Executor response too large');
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    const responseText = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    if (format === 'text') return { status: response.status, body: responseText };
    let parsed: unknown;
    try {
      parsed = JSON.parse(responseText) as unknown;
    } catch {
      parsed = null;
    }
    return { status: response.status, body: parsed };
  }

  async version(): Promise<string> {
    try {
      const response = await this.request('/version', 'GET', undefined, 'text');
      if (
        response.status !== 200 ||
        typeof response.body !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/.test(response.body.trim())
      )
        throw new Error();
      return response.body.trim();
    } catch (error: unknown) {
      throw new ServiceUnavailableException('Não foi possível consultar a versão do executor.', {
        cause: error,
      });
    }
  }

  async pythonLanguageId(): Promise<number> {
    try {
      const response = await this.request('/languages', 'GET');
      if (response.status !== 200 || !Array.isArray(response.body)) throw new Error();
      const language: unknown = response.body.find(
        (item: unknown) =>
          record(item) &&
          typeof item.name === 'string' &&
          /^Python \(3\./.test(item.name) &&
          typeof item.id === 'number' &&
          Number.isSafeInteger(item.id) &&
          item.id > 0 &&
          item.id <= 2147483647,
      );
      if (!record(language) || typeof language.id !== 'number') throw new Error();
      return language.id;
    } catch (error: unknown) {
      throw new ServiceUnavailableException('Executor Python 3 indisponível.', { cause: error });
    }
  }

  async submit(input: TrustedSubmission): Promise<DispatchResult> {
    if (!validSubmission(input)) return { kind: 'rejected' };
    try {
      const response = await this.request(
        '/submissions?base64_encoded=true&wait=false',
        'POST',
        submissionPayload(input),
      );
      if (
        response.status === 201 &&
        record(response.body) &&
        Object.keys(response.body).length === 1 &&
        isToken(response.body.token)
      )
        return { kind: 'submitted', token: response.body.token };
      if ([...REJECTED_REQUEST, 422].includes(response.status)) return { kind: 'rejected' };
      return { kind: 'uncertain' };
    } catch {
      return { kind: 'uncertain' };
    }
  }

  async poll(token: string): Promise<PollResult> {
    try {
      if (!isToken(token)) throw new Error();
      const response = await this.request(
        `/submissions/${token}?base64_encoded=true&fields=${RESULT_FIELDS}`,
        'GET',
      );
      if (response.status !== 200) throw new Error();
      return pollResult(response.body);
    } catch (error: unknown) {
      throw new ServiceUnavailableException(
        'Não foi possível consultar o executor. Tente consultar novamente.',
        { cause: error },
      );
    }
  }

  async submitBatch(items: readonly BatchSubmission[]): Promise<BatchDispatchResult[]> {
    assertBatch(items);
    if (items.some((item) => !validSubmission(item.submission)))
      throw new TypeError('Invalid executor batch.');
    const entries = items.map((item) => ({
      id: item.id,
      payload: submissionPayload(item.submission),
    }));
    const all = (kind: 'uncertain' | 'rejected'): BatchDispatchResult[] =>
      entries.map((item) => ({ id: item.id, outcome: { kind } }));
    try {
      const response = await this.request(
        '/submissions/batch?base64_encoded=true&wait=false',
        'POST',
        { submissions: entries.map((item) => item.payload) },
      );
      if (REJECTED_REQUEST.includes(response.status)) return all('rejected');
      const body = response.body;
      // Creation is positional in this fork. A changed cardinality destroys
      // that association; do not guess which case received a token.
      if (
        ![201, 422].includes(response.status) ||
        !Array.isArray(body) ||
        body.length !== entries.length
      )
        return all('uncertain');
      const counts = new Map<string, number>();
      for (const item of body)
        if (record(item) && isToken(item.token)) {
          const token = item.token.toLowerCase();
          counts.set(token, (counts.get(token) ?? 0) + 1);
        }
      return entries.map((item, index) => {
        const result: unknown = body[index];
        let outcome: DispatchResult = { kind: 'uncertain' };
        if (
          response.status === 201 &&
          record(result) &&
          Object.keys(result).length === 1 &&
          isToken(result.token) &&
          counts.get(result.token.toLowerCase()) === 1
        )
          outcome = { kind: 'submitted', token: result.token };
        else if (validationErrors(result)) outcome = { kind: 'rejected' };
        return { id: item.id, outcome };
      });
    } catch {
      return all('uncertain');
    }
  }

  async pollBatch(items: readonly BatchToken[]): Promise<BatchPollResult[]> {
    assertBatch(items);
    if (
      items.some((item) => !isToken(item.token)) ||
      new Set(items.map((item) => item.token.toLowerCase())).size !== items.length
    )
      throw new TypeError('Invalid executor batch.');
    const entries = items.map((item) => ({ id: item.id, token: item.token }));
    const unavailable = (): BatchPollResult[] =>
      entries.map((item) => ({ ...item, outcome: { kind: 'unavailable' } }));
    try {
      const tokens = encodeURIComponent(entries.map((item) => item.token).join(','));
      const response = await this.request(
        `/submissions/batch?tokens=${tokens}&base64_encoded=true&fields=token,${RESULT_FIELDS}`,
        'GET',
      );
      if (
        response.status !== 200 ||
        !record(response.body) ||
        !Array.isArray(response.body.submissions)
      )
        return unavailable();
      const byToken = new Map<string, unknown>();
      const duplicates = new Set<string>();
      for (const result of response.body.submissions)
        if (record(result) && isToken(result.token)) {
          const token = result.token.toLowerCase();
          if (byToken.has(token)) duplicates.add(token);
          byToken.set(token, result);
        }
      // Reads are matched by token, never by response position. A missing/null,
      // duplicate or invalid item cannot erase valid results of other cases.
      return entries.map((item) => {
        let outcome: BatchPollResult['outcome'] = { kind: 'unavailable' };
        const token = item.token.toLowerCase();
        if (byToken.has(token) && !duplicates.has(token)) {
          try {
            outcome = pollResult(byToken.get(token));
          } catch {
            /* Keep this read unavailable. */
          }
        }
        return { ...item, outcome };
      });
    } catch {
      return unavailable();
    }
  }
}
