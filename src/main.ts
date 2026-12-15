import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { EnvironmentValidationError } from './config/environment.js';
import { EvaluationReconciler } from './modules/attempts/evaluation-reconciler.js';
import type { ApiEnvironment } from './config/environment.js';
import { configureHttp } from './setup-http.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { abortOnError: false });
  const config = app.get<ConfigService<ApiEnvironment, true>>(ConfigService);
  configureHttp(app, { trustProxyHops: config.getOrThrow<number>('TRUST_PROXY_HOPS') });
  app.enableShutdownHooks();
  await app.listen(config.getOrThrow<number>('API_PORT'), config.getOrThrow<string>('API_HOST'));
  // Only the HTTP server reconciles; the CLIs share AppModule but never start it.
  app.get(EvaluationReconciler).start();
}

void bootstrap().catch((error: unknown) => {
  const logger = new Logger('Bootstrap');
  logger.error(
    error instanceof EnvironmentValidationError ? error.message : 'Não foi possível iniciar a API.',
  );
  process.exitCode = 1;
});
