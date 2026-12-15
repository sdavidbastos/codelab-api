import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { configureHttp } from '../src/setup-http.js';
import { openApiDocument, CONTRACT_VERSION } from '../src/modules/contracts/openapi.js';
import { operations, record, validateSchema } from './helpers/contracts.js';

describe('B14 public OpenAPI/strict response schemas and route inventory', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  it('serves the versioned contract without a session and matches the committed artifact', async () => {
    const response = await request(app.getHttpServer()).get('/api/openapi.json').expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual(openApiDocument);
    expect(JSON.parse(await readFile('contracts/openapi.json', 'utf8'))).toEqual(openApiDocument);
    expect(JSON.parse(await readFile('contracts/package.json', 'utf8')).version).toBe(
      CONTRACT_VERSION,
    );
  });
  it('documents every actual controller method exactly once, with no invented routes', () => {
    const actual: string[] = [];
    for (const module of app.get(ModulesContainer).values())
      for (const wrapper of module.controllers.values()) {
        if (!wrapper.metatype) continue;
        const prefix: unknown = Reflect.getMetadata(PATH_METADATA, wrapper.metatype);
        if (typeof prefix !== 'string') continue;
        for (const descriptor of Object.values(
          Object.getOwnPropertyDescriptors(wrapper.metatype.prototype),
        )) {
          const handler: unknown = descriptor.value;
          if (typeof handler !== 'function') continue;
          const path: unknown = Reflect.getMetadata(PATH_METADATA, handler),
            method: unknown = Reflect.getMetadata(METHOD_METADATA, handler);
          if (typeof path !== 'string' || typeof method !== 'number') continue;
          // Nest stores '/' for @Controller()/@Get() without a path: collapse slashes, drop the trailing one.
          const normalized = ('/' + [prefix, path].join('/'))
            .replace(/\/+/g, '/')
            .replace(/(.)\/$/, '$1')
            .replace(/:([A-Za-z0-9]+)/g, '{$1}');
          actual.push(RequestMethod[method].toLowerCase() + ' ' + normalized);
        }
      }
    const documented = [...operations.values()].map((value) => value.method + ' ' + value.path);
    expect(new Set(actual).size).toBe(actual.length);
    expect(documented.sort()).toEqual(actual.sort());
    expect(operations.size).toBe(
      Object.values(openApiDocument.paths).reduce(
        (count, item) => count + Object.keys(item).length,
        0,
      ),
    );
  });
  it('compiles every named schema and rejects unknown component references', () => {
    for (const name of Object.keys(openApiDocument.components.schemas))
      validateSchema(name, undefined);
    expect(() => validateSchema('MissingSchema', {})).toThrow();
  });
  it('declares cookie AND CSRF on protected writes, and no token/callback dispatch fields', () => {
    for (const entry of operations.values())
      if (
        !['get', 'head'].includes(entry.method) &&
        !['registerStudent'].includes(String(entry.operation.operationId))
      ) {
        expect(entry.operation.security).toEqual([{ sessionCookie: [], csrfHeader: [] }]);
      }
    expect(validateSchema('EmptyAction', { force: true })).toBe(false);
    expect(
      validateSchema('AttemptInput', {
        requestId: 'b1400000-0000-4000-8000-000000000001',
        sourceCode: 'print(1)',
        judgeToken: 'private',
      }),
    ).toBe(false);
  });
  it('preserves nullable incomplete results and rejects private fields in public metadata', () => {
    const summary = {
      state: 'INCOMPLETE',
      category: 'OPERATIONAL',
      counts: { expected: 2, accepted: 1, failed: 0, pending: 0, operational: 1 },
      percentage: null,
      allAccepted: null,
    };
    expect(validateSchema('Consolidation', summary)).toBe(true);
    expect(validateSchema('Consolidation', { ...summary, judgeToken: 'private' })).toBe(false);
    expect(
      validateSchema('PublicCase', {
        id: 'b1400000-0000-4000-8000-000000000001',
        position: 1,
        stdin: '1',
        expectedOutput: '1',
        explanation: '',
        visibility: 'HIDDEN',
      }),
    ).toBe(false);
  });
  it('has explicit successful JSON or empty-204 responses for all operations', () => {
    for (const { operation } of operations.values()) {
      expect(record(operation.responses)).toBe(true);
      if (!record(operation.responses)) throw new Error('Missing responses');
      expect(Object.keys(operation.responses).some((code) => /^2\d\d$/.test(code))).toBe(true);
    }
  });
});
