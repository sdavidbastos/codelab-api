import { EnvironmentValidationError, validateEnvironment } from '../src/config/environment.js';

const DATABASE_URL = 'postgresql://codelab_api:synthetic@db:5432/codelab_nest';
const TEST_DATABASE_URL = 'postgresql://codelab_test:synthetic@db-test:5432/codelab_nest_test';

describe('API environment', () => {
  it('defaults HTTP settings but requires a supplied database connection', () => {
    expect(validateEnvironment({ DATABASE_URL })).toMatchObject({
      NODE_ENV: 'development',
      API_HOST: '0.0.0.0',
      API_PORT: 3000,
      DATABASE_URL,
    });
  });
  it('parses the port and accepts a test environment and loopback host', () => {
    expect(
      validateEnvironment({
        NODE_ENV: 'test',
        TEST_DATABASE_URL,
        API_HOST: '127.0.0.1',
        API_PORT: '3001',
      }),
    ).toMatchObject({
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: 3001,
      DATABASE_URL: TEST_DATABASE_URL,
    });
  });
  it.each(['0', '65536', '-1', '3.5', '3000suffix', '3e3', '', 'secret-value'])(
    'rejects invalid port %s',
    (API_PORT) => {
      expect(() => validateEnvironment({ API_PORT })).toThrow(EnvironmentValidationError);
      expect(() => validateEnvironment({ API_PORT })).toThrow('API_PORT');
    },
  );
  it('rejects unrecognized environments', () => {
    expect(() => validateEnvironment({ NODE_ENV: 'staging' })).toThrow('NODE_ENV');
  });
  it('rejects invalid listen hosts', () => {
    expect(() => validateEnvironment({ API_HOST: 'https://example.com/private' })).toThrow(
      'API_HOST',
    );
  });
  it.each([
    undefined,
    '',
    'private-invalid-url',
    'https://user:secret@db/app',
    'postgresql://db/app',
    'postgresql://user:secret@db/',
  ])('rejects missing or invalid database URL %s', (DATABASE_URL) => {
    expect(() => validateEnvironment({ DATABASE_URL })).toThrow('DATABASE_URL');
  });
  it('does not inherit development database credentials during tests', () => {
    expect(() => validateEnvironment({ NODE_ENV: 'test', DATABASE_URL })).toThrow(
      'TEST_DATABASE_URL',
    );
    expect(
      validateEnvironment({ NODE_ENV: 'test', DATABASE_URL, TEST_DATABASE_URL }).DATABASE_URL,
    ).toBe(TEST_DATABASE_URL);
  });
  it.each([
    'postgresql://codelab_test:synthetic@db:5432/codelab_nest_test',
    'postgresql://codelab_test:synthetic@db-test:5432/codelab_nest',
    'postgresql://postgres:synthetic@db-test:5432/codelab_nest_test',
    TEST_DATABASE_URL + '?options=-csearch_path%3Dother',
  ])('rejects a test connection outside its dedicated target', (TEST_DATABASE_URL) => {
    expect(() => validateEnvironment({ NODE_ENV: 'test', TEST_DATABASE_URL })).toThrow(
      'TEST_DATABASE_URL',
    );
  });
  it('does not expose invalid database credentials', () => {
    expect(() =>
      validateEnvironment({ DATABASE_URL: 'https://private-user:private-password@db/app' }),
    ).toThrow('Configuração inválida: DATABASE_URL.');
  });
  it('does not repeat raw values or unrelated credentials in validation errors', () => {
    try {
      validateEnvironment({ API_PORT: 'private-value', SESSION_SECRET: 'another-private-value' });
      throw new Error('Expected an environment validation failure');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(EnvironmentValidationError);
      expect(String(error)).not.toContain('private-value');
      expect(String(error)).not.toContain('another-private-value');
    }
  });
  it('validates the optional executor URL, keeping credentials server-side', () => {
    expect(
      validateEnvironment({
        DATABASE_URL,
        JUDGE0_URL: 'http://executor:2358',
        JUDGE0_AUTH_TOKEN: 'synthetic',
      }),
    ).toMatchObject({
      JUDGE0_URL: 'http://executor:2358',
      JUDGE0_AUTH_TOKEN: 'synthetic',
      JUDGE0_AUTH_HEADER: 'X-Auth-Token',
    });
  });
  it.each([
    'file:///tmp/secret',
    'http://user:secret@executor:2358',
    'http://executor:2358?token=secret',
    'http://executor:2358/path',
  ])('rejects invalid executor configuration', (JUDGE0_URL) => {
    expect(() => validateEnvironment({ DATABASE_URL, JUDGE0_URL })).toThrow(
      'Configuração inválida: JUDGE0_URL.',
    );
  });
  it('does not inherit production executor URL or authentication during tests', () => {
    const result = validateEnvironment({
      NODE_ENV: 'test',
      TEST_DATABASE_URL,
      JUDGE0_URL: 'http://production:2358',
      JUDGE0_AUTH_TOKEN: 'private',
    });
    expect(result).not.toHaveProperty('JUDGE0_URL');
    expect(result).not.toHaveProperty('JUDGE0_AUTH_TOKEN');
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'test',
        TEST_DATABASE_URL,
        TEST_JUDGE0_URL: 'http://production:2358',
      }),
    ).toThrow('TEST_JUDGE0_URL');
  });
  it('defaults to an eight-hour session and local origins without enabling credentialed CORS', () => {
    expect(validateEnvironment({ DATABASE_URL })).toMatchObject({
      SESSION_TTL_SECONDS: 28800,
      SESSION_COOKIE_SECURE: false,
      AUTH_ALLOWED_ORIGINS: [
        'http://localhost:5173',
        'http://localhost:5175',
        'http://localhost:3001',
      ],
    });
  });
  it.each(['0', '59', '604801', '3e3', 'private-invalid-value'])(
    'rejects invalid session TTL %s',
    (SESSION_TTL_SECONDS) => {
      expect(() => validateEnvironment({ DATABASE_URL, SESSION_TTL_SECONDS })).toThrow(
        'SESSION_TTL_SECONDS',
      );
    },
  );
  it('requires secure cookies and explicit HTTPS origins in production', () => {
    expect(() => validateEnvironment({ DATABASE_URL, NODE_ENV: 'production' })).toThrow(
      'AUTH_ALLOWED_ORIGINS',
    );
    expect(() =>
      validateEnvironment({ DATABASE_URL, NODE_ENV: 'production', SESSION_COOKIE_SECURE: 'false' }),
    ).toThrow('SESSION_COOKIE_SECURE');
    expect(
      validateEnvironment({
        DATABASE_URL,
        NODE_ENV: 'production',
        AUTH_ALLOWED_ORIGINS: 'https://codelab.example',
      }),
    ).toMatchObject({
      SESSION_COOKIE_SECURE: true,
      AUTH_ALLOWED_ORIGINS: ['https://codelab.example'],
    });
    expect(() => validateEnvironment({ DATABASE_URL, SESSION_COOKIE_SECURE: 'maybe' })).toThrow(
      'SESSION_COOKIE_SECURE',
    );
  });
  it.each([
    '*',
    'null',
    'https://user:secret@site.example',
    'https://site.example/path',
    'https://site.example?key=secret',
  ])(
    'rejects an invalid origin configuration without echoing its value',
    (AUTH_ALLOWED_ORIGINS) => {
      expect(() => validateEnvironment({ DATABASE_URL, AUTH_ALLOWED_ORIGINS })).toThrow(
        'Configuração inválida: AUTH_ALLOWED_ORIGINS.',
      );
    },
  );
  it('trusts no proxy by default and accepts a small explicit hop count', () => {
    expect(validateEnvironment({ DATABASE_URL }).TRUST_PROXY_HOPS).toBe(0);
    expect(validateEnvironment({ DATABASE_URL, TRUST_PROXY_HOPS: '1' }).TRUST_PROXY_HOPS).toBe(1);
  });
  it.each(['true', '-1', '4', '1.5', 'loopback', ''])(
    'rejects proxy trust %s other than a hop count',
    (TRUST_PROXY_HOPS) => {
      expect(() => validateEnvironment({ DATABASE_URL, TRUST_PROXY_HOPS })).toThrow(
        'Configuração inválida: TRUST_PROXY_HOPS.',
      );
    },
  );
  it('runs the evaluation reconciler every 5 s by default, disabled by default in tests, 0 or 1–60 s when set', () => {
    expect(validateEnvironment({ DATABASE_URL }).EVALUATION_RECONCILER_MS).toBe(5000);
    expect(
      validateEnvironment({ DATABASE_URL, EVALUATION_RECONCILER_MS: '0' }).EVALUATION_RECONCILER_MS,
    ).toBe(0);
    expect(
      validateEnvironment({ NODE_ENV: 'test', TEST_DATABASE_URL }).EVALUATION_RECONCILER_MS,
    ).toBe(0);
    expect(
      validateEnvironment({ DATABASE_URL, EVALUATION_RECONCILER_MS: '60000' })
        .EVALUATION_RECONCILER_MS,
    ).toBe(60000);
  });
  it.each(['999', '60001', '-1', '1.5', 'off', '', '1000000'])(
    'rejects reconciler period %s',
    (EVALUATION_RECONCILER_MS) => {
      expect(() => validateEnvironment({ DATABASE_URL, EVALUATION_RECONCILER_MS })).toThrow(
        'Configuração inválida: EVALUATION_RECONCILER_MS.',
      );
    },
  );
});
