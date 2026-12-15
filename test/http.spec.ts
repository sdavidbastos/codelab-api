import 'reflect-metadata';
import { Body, Controller, INestApplication, Module, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { IsString, MinLength } from 'class-validator';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureHttp } from '../src/setup-http.js';
import { PrismaService } from '../src/database/prisma.service.js';

class ProbeDto {
  @IsString()
  @MinLength(1)
  name!: string;
}

// This controller exists only in the test module, not in the running API.
@Controller('validation-probe')
class ValidationProbeController {
  @Post()
  create(@Body() body: ProbeDto): { name: string } {
    return { name: body.name };
  }
}
@Module({ imports: [AppModule], controllers: [ValidationProbeController] })
class HttpTestModule {}

describe('API HTTP foundation', () => {
  let app: INestApplication;
  let databaseAvailable = true;
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [HttpTestModule] })
      .overrideProvider(PrismaService)
      .useValue({ isReady: async () => databaseAvailable })
      .compile();
    app = module.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });

  it('reports API liveness without claiming database or Judge0 readiness', async () => {
    await request(app.getHttpServer())
      .get('/api/health')
      .expect(200)
      .expect({ status: 'ok', service: 'codelab-api' });
  });
  it('uses the /api prefix', async () => {
    await request(app.getHttpServer()).get('/health').expect(404);
  });
  it('does not fall back to an unvalidated development executor in test mode', () => {
    const original = process.env.JUDGE0_URL;
    process.env.JUDGE0_URL = 'http://private-development-executor:2358';
    try {
      expect(app.get(ConfigService).get('JUDGE0_URL')).toBeUndefined();
    } finally {
      if (original === undefined) delete process.env.JUDGE0_URL;
      else process.env.JUDGE0_URL = original;
    }
  });
  it('reports readiness when the database provider succeeds (simulated)', async () => {
    await request(app.getHttpServer())
      .get('/api/health/ready')
      .expect(200)
      .expect({ status: 'ok', database: 'up' });
  });
  it('returns 503 for database failure while keeping liveness (simulated)', async () => {
    databaseAvailable = false;
    try {
      await request(app.getHttpServer())
        .get('/api/health/ready')
        .expect(503)
        .expect({ status: 'unavailable', database: 'down' });
      await request(app.getHttpServer()).get('/api/health').expect(200);
    } finally {
      databaseAvailable = true;
    }
  });
  it('accepts a validated DTO', async () => {
    await request(app.getHttpServer())
      .post('/api/validation-probe')
      .send({ name: 'Olá' })
      .expect(201)
      .expect({ name: 'Olá' });
  });
  it('rejects undeclared fields instead of forwarding them', async () => {
    await request(app.getHttpServer())
      .post('/api/validation-probe')
      .send({ name: 'Aluno', role: 'TEACHER' })
      .expect(400);
  });
  it('rejects invalid field types', async () => {
    await request(app.getHttpServer()).post('/api/validation-probe').send({ name: 42 }).expect(400);
  });
});
