import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ApiExceptionFilter } from './api-exception.filter.js';

// The largest valid question (DTO limits: 20 cases × 20 000 chars plus content)
// is ~500 KB of text; JSON escaping and multibyte UTF-8 need headroom. Keep in
// step with the web proxy's client_max_body_size.
export const JSON_BODY_LIMIT = '1mb';

export function createInputValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
  });
}

export interface HttpOptions {
  // TRUST_PROXY_HOPS: proxies whose X-Forwarded-For entry is trusted (default 0).
  trustProxyHops?: number;
}

export function configureHttp(app: INestApplication, options: HttpOptions = {}): void {
  const express = app as NestExpressApplication;
  // A hop count, never `true`: Express then takes the address appended by the
  // last trusted proxy, so a client cannot choose its rate-limit identity.
  express.set('trust proxy', options.trustProxyHops ?? 0);
  // Express is this project's only platform. Registered before init, this
  // parser replaces Nest's default 100 KB JSON parser instead of adding one.
  express.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.setGlobalPrefix('api');
  app.use('/api/auth', (_request: IncomingMessage, response: ServerResponse, next: () => void) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Pragma', 'no-cache');
    next();
  });
  // Authored exercises may contain private tests. Do not retain teacher payloads
  // or their previews in browser/shared caches after logout or account changes.
  app.use(
    '/api/questions',
    (_request: IncomingMessage, response: ServerResponse, next: () => void) => {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Pragma', 'no-cache');
      next();
    },
  );
  app.use(
    ['/api/activities', '/api/classrooms', '/api/attempts'],
    (_request: IncomingMessage, response: ServerResponse, next: () => void) => {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Pragma', 'no-cache');
      next();
    },
  );
  app.useGlobalPipes(createInputValidationPipe());
  app.useGlobalFilters(new ApiExceptionFilter(app.getHttpAdapter()));
}
