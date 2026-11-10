import { isIP } from 'node:net';

export type NodeEnvironment = 'development' | 'test' | 'production';
export interface ApiEnvironment {
  NODE_ENV: NodeEnvironment;
  API_HOST: string;
  API_PORT: number;
  DATABASE_URL: string;
  JUDGE0_URL?: string;
  JUDGE0_AUTH_TOKEN?: string;
  JUDGE0_AUTH_HEADER?: string;
}

export class EnvironmentValidationError extends Error {
  constructor(keys: string[]) {
    super(`Configuração inválida: ${keys.join(', ')}.`);
    this.name = 'EnvironmentValidationError';
  }
}

export function validateEnvironment(input: Record<string, unknown>): ApiEnvironment {
  const environment = input.NODE_ENV ?? 'development';
  const host = input.API_HOST ?? '0.0.0.0';
  const rawPort = input.API_PORT ?? '3000';
  if (environment !== 'development' && environment !== 'test' && environment !== 'production') {
    throw new EnvironmentValidationError(['NODE_ENV']);
  }
  if (typeof host !== 'string' || isIP(host) === 0) throw new EnvironmentValidationError(['API_HOST']);
  const port = typeof rawPort === 'string' && /^\d+$/.test(rawPort) ? Number(rawPort) : NaN;
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new EnvironmentValidationError(['API_PORT']);
  }
  const isTest = environment === 'test';
  const databaseUrl = validateDatabaseUrl(isTest ? input.TEST_DATABASE_URL : input.DATABASE_URL, isTest);
  const result: ApiEnvironment = { NODE_ENV: environment, API_HOST: host, API_PORT: port, DATABASE_URL: databaseUrl };
  const judgeUrl = isTest ? input.TEST_JUDGE0_URL : input.JUDGE0_URL;
  if (judgeUrl !== undefined && judgeUrl !== '') {
    try {
      if (typeof judgeUrl !== 'string') throw new Error();
      const url = new URL(judgeUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error();
      if (isTest && !['127.0.0.1', 'localhost', 'judge0-test'].includes(url.hostname)) throw new Error();
      result.JUDGE0_URL = url.origin;
    } catch { throw new EnvironmentValidationError([isTest ? 'TEST_JUDGE0_URL' : 'JUDGE0_URL']); }
  }
  // Tests never inherit the private credentials of the development executor.
  if (!isTest && input.JUDGE0_AUTH_TOKEN !== undefined && input.JUDGE0_AUTH_TOKEN !== '') {
    if (typeof input.JUDGE0_AUTH_TOKEN !== 'string' || /[\r\n]/.test(input.JUDGE0_AUTH_TOKEN)) throw new EnvironmentValidationError(['JUDGE0_AUTH_TOKEN']);
    const header = input.JUDGE0_AUTH_HEADER ?? 'X-Auth-Token';
    if (typeof header !== 'string' || !/^X-[A-Za-z0-9-]{1,60}$/.test(header)) throw new EnvironmentValidationError(['JUDGE0_AUTH_HEADER']);
    result.JUDGE0_AUTH_TOKEN = input.JUDGE0_AUTH_TOKEN;
    result.JUDGE0_AUTH_HEADER = header;
  }
  return result;
}

export function validateDatabaseUrl(value: unknown, isTest: boolean): string {
  const key = isTest ? 'TEST_DATABASE_URL' : 'DATABASE_URL';
  try {
    if (typeof value !== 'string') throw new Error();
    const url = new URL(value);
    if (!['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname ||
      !url.username || !url.password || url.pathname.length < 2 || url.hash) throw new Error();
    // Tests never inherit development credentials or choose an arbitrary target.
    if (isTest && (url.hostname !== 'db-test' || url.pathname !== '/codelab_nest_test' ||
      url.username !== 'codelab_test' || url.search)) throw new Error();
    return value;
  } catch {
    throw new EnvironmentValidationError([key]);
  }
}
