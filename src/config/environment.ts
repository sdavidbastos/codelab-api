import { isIP } from 'node:net';

export type NodeEnvironment = 'development' | 'test' | 'production';
export interface ApiEnvironment {
  NODE_ENV: NodeEnvironment;
  API_HOST: string;
  API_PORT: number;
  DATABASE_URL: string;
  SESSION_TTL_SECONDS: number;
  SESSION_COOKIE_SECURE: boolean;
  AUTH_ALLOWED_ORIGINS: string[];
  TRUST_PROXY_HOPS: number;
  EVALUATION_RECONCILER_MS: number;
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

// A setting as text: environment values are strings; a non-primitive is never a valid setting.
function setting(value: unknown, fallback: string): string {
  if (value === undefined || value === null) return fallback; // same as the former `??`
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : '';
}

export function validateEnvironment(input: Record<string, unknown>): ApiEnvironment {
  const environment = input.NODE_ENV ?? 'development';
  const host = input.API_HOST ?? '0.0.0.0';
  const rawPort = input.API_PORT ?? '3000';
  if (environment !== 'development' && environment !== 'test' && environment !== 'production') {
    throw new EnvironmentValidationError(['NODE_ENV']);
  }
  if (typeof host !== 'string' || isIP(host) === 0)
    throw new EnvironmentValidationError(['API_HOST']);
  const port = typeof rawPort === 'string' && /^\d+$/.test(rawPort) ? Number(rawPort) : NaN;
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new EnvironmentValidationError(['API_PORT']);
  }
  const isTest = environment === 'test';
  const databaseUrl = validateDatabaseUrl(
    isTest ? input.TEST_DATABASE_URL : input.DATABASE_URL,
    isTest,
  );
  const rawTtl = setting(input.SESSION_TTL_SECONDS, '28800');
  const ttl = /^\d+$/.test(rawTtl) ? Number(rawTtl) : NaN;
  if (!Number.isSafeInteger(ttl) || ttl < 60 || ttl > 604800)
    throw new EnvironmentValidationError(['SESSION_TTL_SECONDS']);
  const rawSecure = setting(
    input.SESSION_COOKIE_SECURE,
    environment === 'production' ? 'true' : 'false',
  );
  if (
    !['true', 'false'].includes(rawSecure) ||
    (environment === 'production' && rawSecure !== 'true')
  ) {
    throw new EnvironmentValidationError(['SESSION_COOKIE_SECURE']);
  }
  const rawOrigins =
    input.AUTH_ALLOWED_ORIGINS ??
    (environment === 'production'
      ? ''
      : 'http://localhost:5173,http://localhost:5175,http://localhost:3001');
  let origins: string[];
  try {
    if (typeof rawOrigins !== 'string' || !rawOrigins) throw new Error();
    origins = rawOrigins.split(',').map((value) => {
      const url = new URL(value.trim());
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.origin !== value.trim() ||
        (environment === 'production' && url.protocol !== 'https:')
      )
        throw new Error();
      return url.origin;
    });
  } catch {
    throw new EnvironmentValidationError(['AUTH_ALLOWED_ORIGINS']);
  }
  // Number of reverse proxies in front of the API (web nginx = 1). Only that many
  // X-Forwarded-For entries, counted from the right, are trusted; 0 uses the socket.
  const rawHops = setting(input.TRUST_PROXY_HOPS, '0');
  if (!/^[0-3]$/.test(rawHops)) throw new EnvironmentValidationError(['TRUST_PROXY_HOPS']);
  // R2 reconciler period: finishes evaluations whose student closed the tab. 0 disables it
  // (the default in tests, which drive it explicitly); otherwise 1–60 s.
  const rawReconciler = setting(input.EVALUATION_RECONCILER_MS, isTest ? '0' : '5000');
  const reconcilerMs = /^\d{1,5}$/.test(rawReconciler) ? Number(rawReconciler) : NaN;
  if (!(reconcilerMs === 0 || (reconcilerMs >= 1000 && reconcilerMs <= 60000)))
    throw new EnvironmentValidationError(['EVALUATION_RECONCILER_MS']);
  const result: ApiEnvironment = {
    NODE_ENV: environment,
    API_HOST: host,
    API_PORT: port,
    DATABASE_URL: databaseUrl,
    SESSION_TTL_SECONDS: ttl,
    SESSION_COOKIE_SECURE: rawSecure === 'true',
    AUTH_ALLOWED_ORIGINS: origins,
    TRUST_PROXY_HOPS: Number(rawHops),
    EVALUATION_RECONCILER_MS: reconcilerMs,
  };
  const judgeUrl = isTest ? input.TEST_JUDGE0_URL : input.JUDGE0_URL;
  if (judgeUrl !== undefined && judgeUrl !== '') {
    try {
      if (typeof judgeUrl !== 'string') throw new Error();
      const url = new URL(judgeUrl);
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== '/'
      )
        throw new Error();
      if (isTest && !['127.0.0.1', 'localhost', 'judge0-test'].includes(url.hostname))
        throw new Error();
      result.JUDGE0_URL = url.origin;
    } catch {
      throw new EnvironmentValidationError([isTest ? 'TEST_JUDGE0_URL' : 'JUDGE0_URL']);
    }
  }
  // Tests never inherit the private credentials of the development executor.
  if (!isTest && input.JUDGE0_AUTH_TOKEN !== undefined && input.JUDGE0_AUTH_TOKEN !== '') {
    if (typeof input.JUDGE0_AUTH_TOKEN !== 'string' || /[\r\n]/.test(input.JUDGE0_AUTH_TOKEN))
      throw new EnvironmentValidationError(['JUDGE0_AUTH_TOKEN']);
    const header = input.JUDGE0_AUTH_HEADER ?? 'X-Auth-Token';
    if (typeof header !== 'string' || !/^X-[A-Za-z0-9-]{1,60}$/.test(header))
      throw new EnvironmentValidationError(['JUDGE0_AUTH_HEADER']);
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
    if (
      !['postgresql:', 'postgres:'].includes(url.protocol) ||
      !url.hostname ||
      !url.username ||
      !url.password ||
      url.pathname.length < 2 ||
      url.hash
    )
      throw new Error();
    // Tests never inherit development credentials or choose an arbitrary target.
    if (
      isTest &&
      (url.hostname !== 'db-test' ||
        url.pathname !== '/codelab_nest_test' ||
        url.username !== 'codelab_test' ||
        url.search)
    )
      throw new Error();
    return value;
  } catch {
    throw new EnvironmentValidationError([key]);
  }
}
