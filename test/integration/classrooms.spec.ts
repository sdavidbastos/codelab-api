import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { PasswordService } from '../../src/modules/users/password.service.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { configureHttp } from '../../src/setup-http.js';
import { responseCookie, sessionClient, testPassword, type TestSession } from '../helpers/auth.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
const testUrl = validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('B06 classrooms/enrollments with disposable PostgreSQL and real sessions', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let teacher: TestSession;
  let otherTeacher: TestSession;
  let student: TestSession;
  let otherStudent: TestSession;
  const emails = new Map<string, string>();
  const userIds: string[] = [];
  const classroomIds: string[] = [];
  const http = (session: TestSession) => sessionClient(app, session);
  const path = (id: string) => `/api/classrooms/${id}`;
  const roster = (id: string) => path(id) + '/enrollments';

  async function open(database?: PrismaService) {
    const builder = Test.createTestingModule({ imports: [AppModule] });
    if (database) {
      // Exercise actual B06 database failures separately from the real B05 flow.
      builder
        .overrideProvider(PrismaService)
        .useValue(database)
        .overrideProvider(AuthService)
        .useValue({
          resolve: async () => ({
            token: teacher.cookie.split('=')[1],
            tokenHash: '0'.repeat(64),
            expiresAt: new Date(Date.now() + 60000),
            user: {
              id: teacher.userId,
              name: 'Synthetic teacher',
              email: emails.get(teacher.userId),
              role: 'TEACHER',
            },
          }),
          checkRequestOrigin: () => {},
        });
    }
    const module = await builder.compile();
    const result = module.createNestApplication({ logger: false });
    configureHttp(result);
    await result.init();
    return result;
  }
  async function createClassroom(session = teacher, name = `LP1 ${randomUUID()}`) {
    const response = await http(session)
      .post('/api/classrooms')
      .send({ name, description: 'Prática de Python 3.' })
      .expect(201);
    classroomIds.push(response.body.id);
    return response.body;
  }
  const enroll = (id: string, account = student, actor = teacher) =>
    http(actor)
      .post(roster(id))
      .send({ email: emails.get(account.userId) });
  beforeAll(async () => {
    app = await open();
    prisma = app.get(PrismaService);
    const passwordHash = await app.get(PasswordService).hash(testPassword);
    async function account(role: 'TEACHER' | 'STUDENT'): Promise<TestSession> {
      const user = await prisma.user.create({
        data: {
          name: `Synthetic ${role}`,
          email: `${randomUUID()}@b06.example`,
          passwordHash,
          role,
        },
      });
      userIds.push(user.id);
      emails.set(user.id, user.email);
      const csrf = await request(app.getHttpServer()).get('/api/auth/csrf').expect(200);
      const login = await request(app.getHttpServer())
        .post('/api/auth/login')
        .set('Cookie', responseCookie(csrf))
        .set('X-CSRF-Token', csrf.body.csrfToken)
        .send({ email: user.email, password: testPassword })
        .expect(200);
      return { userId: user.id, cookie: responseCookie(login), csrfToken: login.body.csrfToken };
    }
    teacher = await account('TEACHER');
    otherTeacher = await account('TEACHER');
    student = await account('STUDENT');
    otherStudent = await account('STUDENT');
  });
  afterAll(async () => {
    if (prisma) {
      await prisma.enrollment.deleteMany({ where: { classroomId: { in: classroomIds } } });
      await prisma.classroom.deleteMany({ where: { id: { in: classroomIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await app?.close();
  });

  it('creates a classroom with the session teacher and explicit projections', async () => {
    const result = await http(teacher)
      .post('/api/classrooms')
      .send({ name: '  LP1 — ação 👩🏽‍💻  ', description: ' texto \n' })
      .expect(201);
    const id = result.body.id;
    classroomIds.push(id);
    expect(result.body).toMatchObject({
      name: 'LP1 — ação 👩🏽‍💻',
      description: ' texto \n',
      teacher: { id: teacher.userId, name: 'Synthetic TEACHER' },
    });
    expect(Object.keys(result.body).sort()).toEqual([
      'createdAt',
      'description',
      'id',
      'name',
      'teacher',
      'updatedAt',
    ]);
    expect(Object.keys(result.body.teacher).sort()).toEqual(['id', 'name']);
    expect(result.headers['cache-control']).toBe('no-store');
    const stored = await prisma.classroom.findUniqueOrThrow({ where: { id } });
    expect(stored.teacherId).toBe(teacher.userId);
  });
  it('accepts an omitted or cleared description and permits independent classes with the same name', async () => {
    const one = await http(teacher).post('/api/classrooms').send({ name: 'LP1' }).expect(201);
    classroomIds.push(one.body.id);
    const two = await createClassroom(teacher, 'LP1');
    expect(one.body.id).not.toBe(two.id);
    expect(one.body.description).toBe('');
    await http(teacher).patch(path(two.id)).send({ description: '' }).expect(200);
    expect((await http(teacher).get(path(two.id)).expect(200)).body.description).toBe('');
  });
  it('updates only supplied fields and refuses responsibility/identity changes or an empty patch', async () => {
    const classroom = await createClassroom();
    const updated = await http(teacher)
      .patch(path(classroom.id))
      .send({ name: '  Nova turma  ' })
      .expect(200);
    expect(updated.body).toMatchObject({
      name: 'Nova turma',
      description: classroom.description,
      teacher: classroom.teacher,
    });
    for (const input of [
      {},
      { teacherId: otherTeacher.userId },
      { id: randomUUID() },
      { description: null },
    ]) {
      await http(teacher).patch(path(classroom.id)).send(input).expect(400);
    }
    expect(
      (await prisma.classroom.findUniqueOrThrow({ where: { id: classroom.id } })).teacherId,
    ).toBe(teacher.userId);
  });
  it('scopes teacher lists, searches and paginated totals to the responsible teacher', async () => {
    const marker = randomUUID();
    const first = await createClassroom(teacher, `${marker} LP1 A`);
    const second = await createClassroom(teacher, `${marker} LP1 B`);
    await createClassroom(otherTeacher, `${marker} LP1 secret`);
    const page1 = await http(teacher)
      .get(`/api/classrooms?search=${marker}&pageSize=1`)
      .expect(200);
    const page2 = await http(teacher)
      .get(`/api/classrooms?search=${marker}&pageSize=1&page=2`)
      .expect(200);
    expect(page1.body).toMatchObject({ total: 2, page: 1, pageSize: 1 });
    expect(page2.body.total).toBe(2);
    expect([page1.body.items[0].id, page2.body.items[0].id].sort()).toEqual(
      [first.id, second.id].sort(),
    );
    expect(
      (await http(teacher).get(`/api/classrooms?search=${marker}&page=3&pageSize=1`).expect(200))
        .body.items,
    ).toEqual([]);
  });
  it('does not give another teacher access to any classroom or enrollment operation', async () => {
    const classroom = await createClassroom();
    await enroll(classroom.id).expect(201);
    await http(otherTeacher).get(path(classroom.id)).expect(404);
    await http(otherTeacher).patch(path(classroom.id)).send({ name: 'Taken over' }).expect(404);
    await http(otherTeacher).get(roster(classroom.id)).expect(404);
    await enroll(classroom.id, otherStudent, otherTeacher).expect(404);
    await http(otherTeacher)
      .delete(roster(classroom.id) + '/' + student.userId)
      .expect(404);
    // Check classroom ownership before looking up a guessed target account.
    const missing = await http(otherTeacher)
      .post(roster(classroom.id))
      .send({ email: 'missing@example.test' })
      .expect(404);
    expect(missing.body.message).toBe('Turma não encontrada.');
    const stored = await prisma.enrollment.findUniqueOrThrow({
      where: { classroomId_studentId: { classroomId: classroom.id, studentId: student.userId } },
    });
    expect(stored.revokedAt).toBeNull();
  });
  it('requires the teacher role for administration even when the student belongs to the class', async () => {
    const classroom = await createClassroom();
    await enroll(classroom.id).expect(201);
    await http(student).post('/api/classrooms').send({ name: 'Unauthorized' }).expect(403);
    await http(student).patch(path(classroom.id)).send({ name: 'Unauthorized' }).expect(403);
    await enroll(classroom.id, otherStudent, student).expect(403);
    await http(student).get(roster(classroom.id)).expect(403);
    await http(student)
      .delete(roster(classroom.id) + '/' + student.userId)
      .expect(403);
  });
  it('enrolls an existing student by normalized email and returns only authorized roster fields', async () => {
    const classroom = await createClassroom();
    const email = emails.get(student.userId)!;
    const result = await http(teacher)
      .post(roster(classroom.id))
      .send({ email: `  ${email.toUpperCase()}  ` })
      .expect(201);
    expect(result.body.student).toEqual({ id: student.userId, name: 'Synthetic STUDENT', email });
    expect(Object.keys(result.body).sort()).toEqual(['createdAt', 'id', 'student', 'updatedAt']);
    const stored = await prisma.enrollment.findUniqueOrThrow({ where: { id: result.body.id } });
    expect(stored).toMatchObject({
      classroomId: classroom.id,
      studentId: student.userId,
      revokedAt: null,
    });
  });
  it('refuses a teacher or unknown account as an enrollment target without partial writes', async () => {
    const classroom = await createClassroom();
    for (const email of [emails.get(otherTeacher.userId), 'missing@example.test']) {
      const result = await http(teacher).post(roster(classroom.id)).send({ email }).expect(404);
      expect(result.body.message).toBe('Aluno não encontrado.');
    }
    expect(await prisma.enrollment.count({ where: { classroomId: classroom.id } })).toBe(0);
  });
  it('refuses duplicate active enrollment and also enforces uniqueness in PostgreSQL', async () => {
    const classroom = await createClassroom();
    const first = await enroll(classroom.id).expect(201);
    await enroll(classroom.id).expect(409);
    expect(await prisma.enrollment.count({ where: { classroomId: classroom.id } })).toBe(1);
    await expect(
      prisma.enrollment.create({ data: { classroomId: classroom.id, studentId: student.userId } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    expect((await http(teacher).get(roster(classroom.id)).expect(200)).body.items[0].id).toBe(
      first.body.id,
    );
  });
  it('serializes concurrent duplicate enrollments and does not report an infrastructure failure', async () => {
    const classroom = await createClassroom();
    const responses = await Promise.all([enroll(classroom.id), enroll(classroom.id)]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.enrollment.count({ where: { classroomId: classroom.id } })).toBe(1);
  });
  it('lists only active classrooms for the authenticated student across multiple teachers', async () => {
    const marker = randomUUID();
    const own = await createClassroom(teacher, `${marker} A`);
    const another = await createClassroom(otherTeacher, `${marker} B`);
    const notEnrolled = await createClassroom(teacher, `${marker} private`);
    await enroll(own.id).expect(201);
    await enroll(another.id, student, otherTeacher).expect(201);
    await enroll(notEnrolled.id, otherStudent).expect(201);
    const list = await http(student).get(`/api/classrooms?search=${marker}`).expect(200);
    expect(list.body.total).toBe(2);
    expect(list.body.items.map((c: { id: string }) => c.id).sort()).toEqual(
      [own.id, another.id].sort(),
    );
    await http(student).get(path(notEnrolled.id)).expect(404);
    expect(
      (
        await http(student)
          .get('/api/classrooms?search=' + encodeURIComponent(notEnrolled.name))
          .expect(200)
      ).body.total,
    ).toBe(0);
    expect(
      await prisma.enrollment.count({
        where: { studentId: student.userId, classroomId: { in: [own.id, another.id] } },
      }),
    ).toBe(2);
  });
  it('does not reveal peers, account emails or enrollment rows in the student classroom projection', async () => {
    const classroom = await createClassroom();
    await enroll(classroom.id).expect(201);
    await enroll(classroom.id, otherStudent).expect(201);
    const result = await http(student).get(path(classroom.id)).expect(200);
    expect(result.body).toEqual(classroom);
    const json = JSON.stringify(result.body);
    for (const secret of [
      otherStudent.userId,
      emails.get(teacher.userId)!,
      emails.get(otherStudent.userId)!,
      'passwordHash',
      'enrollments',
    ])
      expect(json).not.toContain(secret);
  });
  it('paginates the teacher roster with a scoped total, including an empty roster', async () => {
    const classroom = await createClassroom();
    expect((await http(teacher).get(roster(classroom.id)).expect(200)).body).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
    await enroll(classroom.id).expect(201);
    await enroll(classroom.id, otherStudent).expect(201);
    const page1 = await http(teacher)
      .get(roster(classroom.id) + '?pageSize=1')
      .expect(200);
    const page2 = await http(teacher)
      .get(roster(classroom.id) + '?pageSize=1&page=2')
      .expect(200);
    expect(page1.body.total).toBe(2);
    expect(page2.body.total).toBe(2);
    expect(page1.body.items[0].student.id).not.toBe(page2.body.items[0].student.id);
    expect(
      (
        await http(teacher)
          .get(roster(classroom.id) + '?pageSize=1&page=3')
          .expect(200)
      ).body.items,
    ).toEqual([]);
  });
  it('revokes membership durably and removes student access immediately without ending their session', async () => {
    const classroom = await createClassroom();
    const joined = await enroll(classroom.id).expect(201);
    await enroll(classroom.id, otherStudent).expect(201);
    await http(teacher)
      .delete(roster(classroom.id) + '/' + student.userId)
      .expect(204);
    const stored = await prisma.enrollment.findUniqueOrThrow({ where: { id: joined.body.id } });
    expect(stored.revokedAt).not.toBeNull();
    await http(student).get(path(classroom.id)).expect(404);
    expect(
      (
        await http(student)
          .get('/api/classrooms?search=' + encodeURIComponent(classroom.name))
          .expect(200)
      ).body.total,
    ).toBe(0);
    await http(student).get('/api/auth/me').expect(200);
    await http(otherStudent).get(path(classroom.id)).expect(200);
    const active = await http(teacher).get(roster(classroom.id)).expect(200);
    expect(active.body.total).toBe(1);
    expect(active.body.items[0].student.id).toBe(otherStudent.userId);
  });
  it('makes repeated revocation idempotent while returning 404 for a nonexistent link', async () => {
    const classroom = await createClassroom();
    const joined = await enroll(classroom.id).expect(201);
    const endpoint = roster(classroom.id) + '/' + student.userId;
    await http(teacher).delete(endpoint).expect(204);
    const first = await prisma.enrollment.findUniqueOrThrow({ where: { id: joined.body.id } });
    await http(teacher).delete(endpoint).expect(204);
    const second = await prisma.enrollment.findUniqueOrThrow({ where: { id: joined.body.id } });
    expect(second.revokedAt).toEqual(first.revokedAt);
    expect(second.updatedAt).toEqual(first.updatedAt);
    await http(teacher)
      .delete(roster(classroom.id) + '/' + otherStudent.userId)
      .expect(404);
  });
  it('revokes only the requested classroom link for a student enrolled in multiple classes', async () => {
    const first = await createClassroom();
    const second = await createClassroom(otherTeacher);
    await enroll(first.id).expect(201);
    const otherLink = await enroll(second.id, student, otherTeacher).expect(201);
    await http(teacher)
      .delete(roster(first.id) + '/' + student.userId)
      .expect(204);
    await http(student).get(path(first.id)).expect(404);
    await http(student).get(path(second.id)).expect(200);
    expect(
      (await prisma.enrollment.findUniqueOrThrow({ where: { id: otherLink.body.id } })).revokedAt,
    ).toBeNull();
  });
  it('reactivates a revoked link with the same ID and original creation date', async () => {
    const classroom = await createClassroom();
    const first = await enroll(classroom.id).expect(201);
    await http(teacher)
      .delete(roster(classroom.id) + '/' + student.userId)
      .expect(204);
    const again = await enroll(classroom.id).expect(201);
    expect(again.body.id).toBe(first.body.id);
    expect(again.body.createdAt).toBe(first.body.createdAt);
    expect(await prisma.enrollment.count({ where: { classroomId: classroom.id } })).toBe(1);
    await http(student).get(path(classroom.id)).expect(200);
  });
  it('serializes re-enrollment against revocation and keeps visibility consistent with the committed link', async () => {
    const classroom = await createClassroom();
    await enroll(classroom.id).expect(201);
    const [join, revoke] = await Promise.all([
      enroll(classroom.id),
      http(teacher).delete(roster(classroom.id) + '/' + student.userId),
    ]);
    expect(revoke.status).toBe(204);
    expect([201, 409]).toContain(join.status);
    const stored = await prisma.enrollment.findUniqueOrThrow({
      where: { classroomId_studentId: { classroomId: classroom.id, studentId: student.userId } },
    });
    const active = stored.revokedAt === null;
    expect(active).toBe(join.status === 201);
    await http(student)
      .get(path(classroom.id))
      .expect(active ? 200 : 404);
    expect((await http(teacher).get(roster(classroom.id)).expect(200)).body.total).toBe(
      active ? 1 : 0,
    );
  });
  it('requires CSRF on all mutations and leaves existing data unchanged on rejection', async () => {
    const classroom = await createClassroom();
    const joined = await enroll(classroom.id).expect(201);
    const client = request(app.getHttpServer());
    await client
      .post('/api/classrooms')
      .set('Cookie', teacher.cookie)
      .send({ name: 'Must not create' })
      .expect(403);
    await client
      .patch(path(classroom.id))
      .set('Cookie', teacher.cookie)
      .send({ name: 'Must not change' })
      .expect(403);
    await client
      .post(roster(classroom.id))
      .set('Cookie', teacher.cookie)
      .send({ email: emails.get(otherStudent.userId) })
      .expect(403);
    await client
      .delete(roster(classroom.id) + '/' + student.userId)
      .set('Cookie', teacher.cookie)
      .expect(403);
    expect((await http(teacher).get(path(classroom.id)).expect(200)).body).toEqual(classroom);
    expect(
      (await prisma.enrollment.findUniqueOrThrow({ where: { id: joined.body.id } })).revokedAt,
    ).toBeNull();
  });
  it('returns 404 for unknown classrooms and never lists a global directory', async () => {
    const id = randomUUID();
    await http(teacher).get(path(id)).expect(404);
    await http(teacher).patch(path(id)).send({ name: 'Unknown' }).expect(404);
    await http(teacher).get(roster(id)).expect(404);
    await enroll(id).expect(404);
    await http(teacher)
      .delete(roster(id) + '/' + student.userId)
      .expect(404);
    await request(app.getHttpServer()).get('/api/classrooms').expect(401);
  });
  it('keeps classroom, enrollment and session data across application restart', async () => {
    const classroom = await createClassroom();
    const joined = await enroll(classroom.id).expect(201);
    await app.close();
    app = await open();
    prisma = app.get(PrismaService);
    expect((await http(student).get(path(classroom.id)).expect(200)).body).toEqual(classroom);
    expect((await http(teacher).get(roster(classroom.id)).expect(200)).body.items[0]).toEqual(
      joined.body,
    );
  });
  it('does not leave a membership or change classroom timestamps after a real enrollment write failure', async () => {
    const classroom = await createClassroom();
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION b06_reject_enrollment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic enrollment failure'; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER b06_reject BEFORE INSERT ON "Enrollment" FOR EACH ROW EXECUTE FUNCTION b06_reject_enrollment()`,
    );
    try {
      const failed = await enroll(classroom.id).expect(503);
      expect(failed.body.message).toBe('Não foi possível acessar as matrículas.');
      expect(JSON.stringify(failed.body)).not.toContain('synthetic enrollment failure');
      expect(await prisma.enrollment.count({ where: { classroomId: classroom.id } })).toBe(0);
      expect((await http(teacher).get(path(classroom.id)).expect(200)).body).toEqual(classroom);
      await http(student).get(path(classroom.id)).expect(404);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER b06_reject ON "Enrollment"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION b06_reject_enrollment()`);
    }
    await enroll(classroom.id).expect(201);
  });
  it('uses restrictive foreign keys to preserve enrollment relationships', async () => {
    const classroom = await createClassroom();
    await enroll(classroom.id).expect(201);
    await expect(prisma.classroom.delete({ where: { id: classroom.id } })).rejects.toMatchObject({
      code: 'P2003',
    });
    await expect(prisma.user.delete({ where: { id: student.userId } })).rejects.toMatchObject({
      code: 'P2003',
    });
    await expect(prisma.user.delete({ where: { id: teacher.userId } })).rejects.toMatchObject({
      code: 'P2003',
    });
    await http(student).get(path(classroom.id)).expect(200);
  });
  it('sanitizes actual database failures in both B06 services', async () => {
    const url = new URL(testUrl);
    url.port = '1';
    const failedApp = await open(
      new PrismaService(new ConfigService({ DATABASE_URL: url.toString() })),
    );
    const client = sessionClient(failedApp, teacher);
    try {
      const responses = [
        await client.get('/api/classrooms').expect(503),
        await client.post('/api/classrooms').send({ name: 'Synthetic unreachable' }).expect(503),
        await client.get(roster(randomUUID())).expect(503),
        await client
          .post(roster(randomUUID()))
          .send({ email: emails.get(student.userId) })
          .expect(503),
      ];
      expect(responses[0].body.message).toBe('Não foi possível acessar as turmas.');
      expect(responses[2].body.message).toBe('Não foi possível acessar as matrículas.');
      for (const response of responses) {
        expect(JSON.stringify(response.body)).not.toMatch(
          /postgresql:|passwordHash|SELECT|connectionString/,
        );
        expect(response.headers['cache-control']).toBe('no-store');
      }
    } finally {
      await failedApp.close();
    }
  });
});
