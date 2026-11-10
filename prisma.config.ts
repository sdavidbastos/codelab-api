import { defineConfig } from 'prisma/config';
import { validateDatabaseUrl } from './src/config/environment.js';

const isTest = process.env.NODE_ENV === 'test';
const rawUrl = isTest ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Generation needs no connection. Migration commands require the supplied URL.
  datasource: { url: rawUrl === undefined ? undefined : validateDatabaseUrl(rawUrl, isTest) },
});
