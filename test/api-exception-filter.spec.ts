import 'reflect-metadata';
import {
  Controller,
  Get,
  Post,
  ServiceUnavailableException,
  type INestApplication,
  type LoggerService,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { TooManyRequestsException } from '../src/modules/rate-limit/too-many-requests.exception.js';
import { configureHttp } from '../src/setup-http.js';

const SECRET = 'R1_PRIVATE_print(input())_hidden-case';
class DriverError extends Error {
  code = 'P2010';
}

@Controller('probe')
class ProbeController {
  @Get('crash') crash() {
    throw new Error(SECRET);
  }
  @Get('wrapped/:id') wrapped() {
    throw new ServiceUnavailableException('Serviço indisponível.', {
      cause: new DriverError(SECRET),
    });
  }
  @Get('limited') limited() {
    throw new TooManyRequestsException('Aguarde.', 1500);
  }
  @Post('body') body() {
    return {};
  }
}

describe('R1 global exception filter: sanitized responses and structured logs', () => {
  let app: INestApplication;
  const lines: { level: string; text: string }[] = [];
  const capture = (level: string) => (message: unknown) => {
    lines.push({ level, text: String(message) });
  };
  const logger: LoggerService = {
    log: capture('log'),
    error: capture('error'),
    warn: capture('warn'),
    debug: capture('debug'),
    verbose: capture('verbose'),
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [ProbeController] }).compile();
    app = module.createNestApplication({ logger });
    configureHttp(app);
    await app.init();
  });
  beforeEach(() => {
    lines.length = 0;
  });
  afterAll(async () => {
    await app.close();
  });
  const logged = () =>
    lines
      .filter((line) => line.text.includes('"event"'))
      .map((line) => ({ level: line.level, entry: JSON.parse(line.text) as unknown }));

  it('answers unexpected errors with an opaque 500 and logs class only, never the message or stack', async () => {
    const response = await request(app.getHttpServer()).get('/api/probe/crash').expect(500);
    expect(JSON.stringify(response.body)).not.toContain(SECRET);
    expect(logged()).toEqual([
      {
        level: 'error',
        entry: {
          event: 'request_failed',
          method: 'GET',
          route: '/api/probe/crash',
          status: 500,
          error: 'Error',
        },
      },
    ]);
    expect(lines.some((line) => line.text.includes(SECRET))).toBe(false);
  });
  it('logs the cause class and code of a sanitized 503 with the route pattern, not the identifier', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/probe/wrapped/b1400000-0000-4000-8000-000000000001?token=private')
      .expect(503);
    expect(response.body.message).toBe('Serviço indisponível.');
    expect(logged()).toEqual([
      {
        level: 'error',
        entry: {
          event: 'request_failed',
          method: 'GET',
          route: '/api/probe/wrapped/:id',
          status: 503,
          error: 'DriverError',
          code: 'P2010',
        },
      },
    ]);
    expect(
      lines.some(
        (line) =>
          line.text.includes(SECRET) ||
          line.text.includes('private') ||
          line.text.includes('b1400000'),
      ),
    ).toBe(false);
  });
  it('warns on quota rejections and sets Retry-After from the body', async () => {
    const response = await request(app.getHttpServer()).get('/api/probe/limited').expect(429);
    expect(response.body.retryAfterSeconds).toBe(2);
    expect(response.headers['retry-after']).toBe('2');
    expect(logged()).toEqual([
      {
        level: 'warn',
        entry: {
          event: 'request_limited',
          method: 'GET',
          route: '/api/probe/limited',
          status: 429,
          error: 'TooManyRequestsException',
        },
      },
    ]);
  });
  it('keeps parser client errors generic and unlogged', async () => {
    await request(app.getHttpServer())
      .post('/api/probe/body')
      .set('Content-Type', 'application/json')
      .send('{"a":')
      .expect(400);
    const large = await request(app.getHttpServer())
      .post('/api/probe/body')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ text: 'x'.repeat(1_100_000) }))
      .expect(413);
    expect(large.body).toEqual({ statusCode: 413, message: 'request entity too large' });
    expect(logged()).toEqual([]);
  });
});
