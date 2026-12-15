import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { AppModule } from '../../src/app.module.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { Judge0Port } from '../../src/integrations/judge0/judge0.port.js';
import { UsersService } from '../../src/modules/users/users.service.js';
import { configureHttp } from '../../src/setup-http.js';
import { backendContractFlow, type FlowCredentials } from '../helpers/backend-contract-flow.js';
import { operations } from '../helpers/contracts.js';

// Opt-in (scripts/test-backend-real): disposable PostgreSQL and the REAL Judge0
// behind the judge0-test proxy. Every response is checked against the strict
// public contract; no simulated executor is involved.
if (process.env.NODE_ENV !== 'test') throw new Error('The B14 flow requires NODE_ENV=test');
validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('B14 complete HTTP flow with synthetic accounts and the real executor', () => {
  let app: INestApplication | undefined;
  let port = 0;

  async function start(): Promise<INestApplication> {
    const instance = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
    configureHttp(instance);
    await instance.listen(0, '127.0.0.1');
    port = (instance.getHttpServer().address() as AddressInfo).port;
    app = instance;
    return instance;
  }
  // A real process-level restart would also work; closing the app drops every
  // in-memory object and pool, so only PostgreSQL state survives.
  async function restart(): Promise<void> {
    await app?.close();
    app = undefined;
    await start();
  }
  afterAll(async () => {
    await app?.close();
  });

  it('covers every public operation, privacy, retention across restart and real verdicts', async () => {
    const instance = await start();
    try {
      await instance.get(Judge0Port).version();
    } catch {
      throw new Error(
        'Judge0 is not reachable through judge0-test. Start the existing executor stack.',
      );
    }
    const users = instance.get(UsersService);
    const teacher: FlowCredentials = {
      email: `${randomUUID()}@b14.example`,
      password: randomBytes(18).toString('base64url'),
    };
    const otherTeacher: FlowCredentials = {
      email: `${randomUUID()}@b14.example`,
      password: randomBytes(18).toString('base64url'),
    };
    await users.createTeacher({ name: 'Synthetic B14 teacher', ...teacher });
    await users.createTeacher({ name: 'Synthetic B14 other teacher', ...otherTeacher });

    const result = await backendContractFlow({
      baseUrl: () => `http://127.0.0.1:${port}/api`,
      teacher,
      otherTeacher,
      restart,
    });

    expect(result).toMatchObject({
      passed: true,
      retainedAfterRestart: true,
      privateFeedbackProtected: true,
      writesRetried: false,
    });
    expect(result.operationsCovered).toBe(operations.size);
    // Counts only, no bodies, secrets or engine tokens.
    console.log(JSON.stringify({ check: 'B14 backend contract flow (real Judge0)', ...result }));
  });
});
