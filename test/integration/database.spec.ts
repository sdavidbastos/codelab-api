import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { configureHttp } from '../../src/setup-http.js';

// This suite accepts only the disposable target. It never reads DATABASE_URL.
if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
const testUrl = validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

async function openApp(database?: PrismaService): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (database) builder.overrideProvider(PrismaService).useValue(database);
  const module = await builder.compile();
  const app = module.createNestApplication({ logger: false });
  configureHttp(app);
  await app.init();
  return app;
}

describe('Prisma with disposable PostgreSQL (real integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await openApp();
    prisma = app.get(PrismaService);
    // Test fixture only: domain tables are introduced in their own tasks.
    await prisma.$executeRaw`CREATE TABLE b02_persistence_probe (id TEXT PRIMARY KEY, value TEXT NOT NULL)`;
  });
  afterAll(async () => {
    if (prisma) await prisma.$executeRaw`DROP TABLE IF EXISTS b02_persistence_probe`;
    await app?.close();
  });

  it('connects to the test database as its own unprivileged role', async () => {
    const rows = await prisma.$queryRaw<
      { database: string; username: string; superuser: boolean; create_db: boolean }[]
    >`
      SELECT current_database() AS database, current_user AS username,
        rolsuper AS superuser, rolcreatedb AS create_db FROM pg_roles WHERE rolname = current_user`;
    expect(rows).toEqual([
      {
        database: 'codelab_nest_test',
        username: 'codelab_test',
        superuser: false,
        create_db: false,
      },
    ]);
  });
  it('applies the baseline once even after deploying migrations twice', async () => {
    const rows = await prisma.$queryRaw<{ migration_name: string }[]>`
      SELECT migration_name FROM "_prisma_migrations"
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL AND migration_name = '20261107000100_database_baseline'`;
    expect(rows).toEqual([{ migration_name: '20261107000100_database_baseline' }]);
  });
  it('rolls back a failed transaction', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`INSERT INTO b02_persistence_probe (id, value) VALUES ('rollback', 'must disappear')`;
        throw new Error('synthetic rollback');
      }),
    ).rejects.toThrow('synthetic rollback');
    const rows = await prisma.$queryRaw`SELECT id FROM b02_persistence_probe WHERE id = 'rollback'`;
    expect(rows).toEqual([]);
  });
  it('preserves committed UTF-8 data across application shutdown/reopening', async () => {
    const value = 'Programação 1 — olá 👩🏽‍💻';
    await prisma.$executeRaw`INSERT INTO b02_persistence_probe (id, value) VALUES ('committed', ${value})`;
    await app.close();
    app = await openApp();
    prisma = app.get(PrismaService);
    const rows =
      await prisma.$queryRaw`SELECT value FROM b02_persistence_probe WHERE id = 'committed'`;
    expect(rows).toEqual([{ value }]);
  });
  it('reports readiness after a real database query', async () => {
    await request(app.getHttpServer())
      .get('/api/health/ready')
      .expect(200)
      .expect({ status: 'ok', database: 'up' });
  });
  it('returns only a sanitized 503 for real connection failure while liveness stays up', async () => {
    const unreachable = new URL(testUrl);
    unreachable.port = '1';
    const database = new PrismaService(new ConfigService({ DATABASE_URL: unreachable.toString() }));
    const failedApp = await openApp(database);
    try {
      await request(failedApp.getHttpServer())
        .get('/api/health/ready')
        .expect(503)
        .expect({ status: 'unavailable', database: 'down' });
      await request(failedApp.getHttpServer())
        .get('/api/health')
        .expect(200)
        .expect({ status: 'ok', service: 'codelab-api' });
    } finally {
      await failedApp.close();
    }
  });
});
