import 'reflect-metadata';
import { Test, type TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { validateDatabaseUrl } from '../../src/config/environment.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AppModule } from '../../src/app.module.js';
import { QuestionsService } from '../../src/modules/questions/questions.service.js';
import { STARTER_QUESTIONS } from '../../src/modules/starter-questions/starter-questions.catalog.js';
import { StarterQuestionsService } from '../../src/modules/starter-questions/starter-questions.service.js';
import { deleteQuestionFixtures } from '../helpers/questions.js';

if (process.env.NODE_ENV !== 'test') throw new Error('Integration tests require NODE_ENV=test');
validateDatabaseUrl(process.env.TEST_DATABASE_URL, true);

describe('Starter questions provisioned per teacher with disposable PostgreSQL', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let questions: QuestionsService;
  let starter: StarterQuestionsService;
  const users: string[] = [];
  const titles = STARTER_QUESTIONS.map((item) => item.question.title).sort();
  const page = { page: 1, pageSize: 50 };

  async function user(role: 'TEACHER' | 'STUDENT') {
    const created = await prisma.user.create({
      data: {
        name: `Synthetic ${role}`,
        email: `${randomUUID()}@starter.example`,
        passwordHash: 'synthetic',
        role,
      },
    });
    users.push(created.id);
    return created.id;
  }
  const owned = (authorId: string) => questions.list(page, authorId);

  beforeAll(async () => {
    module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    await module.init();
    prisma = module.get(PrismaService);
    questions = module.get(QuestionsService);
    starter = module.get(StarterQuestionsService);
  });
  afterAll(async () => {
    if (prisma) {
      // Only this suite sets starterKey: also remove copies given to teachers of earlier suites.
      const rows = await prisma.question.findMany({
        where: { OR: [{ authorId: { in: users } }, { starterKey: { not: null } }] },
        select: { id: true },
      });
      await deleteQuestionFixtures(
        prisma,
        rows.map((row) => row.id),
      );
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await module?.close();
  });

  it('gives a teacher one published version 1 of every entry, with public cases for students and hidden ones kept internal', async () => {
    const teacher = await user('TEACHER');
    const other = await user('TEACHER');
    expect(await starter.provisionTeacher(teacher)).toBe(STARTER_QUESTIONS.length);

    const list = await owned(teacher);
    expect(list.total).toBe(STARTER_QUESTIONS.length);
    expect(list.items.map((item) => item.title).sort()).toEqual(titles);
    for (const item of list.items) {
      expect(item).toMatchObject({
        status: 'PUBLISHED',
        latestVersionNumber: 1,
        language: 'python3',
        comparisonPolicy: 'judge0_text_rstrip_v1',
      });
      const entry = STARTER_QUESTIONS.find(
        (candidate) => candidate.question.title === item.title,
      )!.question;
      const cases = entry.testCases ?? [];
      expect(item.testCaseCount).toBe(cases.length);
      const editor = await questions.get(item.id, teacher);
      expect(editor).not.toHaveProperty('starterKey');
      const version = await questions.getVersion(item.id, 1, teacher);
      expect(
        version.testCases.map(({ stdin, expectedOutput, explanation, visibility }) => ({
          stdin,
          expectedOutput,
          explanation,
          visibility,
        })),
      ).toEqual(cases);
      const preview = await questions.previewVersion(item.id, 1, teacher);
      expect(preview.testCases).toHaveLength(cases.filter((c) => c.visibility === 'PUBLIC').length);
    }
    expect((await owned(other)).total).toBe(0);
    await expect(questions.get(list.items[0].id, other)).rejects.toMatchObject({ status: 404 });
  });

  it('is idempotent and keeps a renamed, revised copy instead of recreating it', async () => {
    const teacher = await user('TEACHER');
    expect(await starter.provisionTeacher(teacher)).toBe(STARTER_QUESTIONS.length);
    expect(await starter.provisionTeacher(teacher)).toBe(0);

    const [first] = (await owned(teacher)).items;
    await questions.openDraft(first.id, teacher);
    await questions.update(first.id, { title: 'Minha versão revisada' }, teacher);
    expect(await questions.publish(first.id, teacher)).toMatchObject({
      latestVersionNumber: 2,
      title: 'Minha versão revisada',
    });

    expect(await starter.provisionTeacher(teacher)).toBe(0);
    expect((await owned(teacher)).total).toBe(STARTER_QUESTIONS.length);
  });

  it('adopts a question the teacher already wrote with the same title and leaves it untouched', async () => {
    const teacher = await user('TEACHER');
    const mine = await questions.create(
      {
        title: 'Par ou ímpar',
        statement: 'Minha própria versão do exercício.',
        testCases: [{ stdin: '1\n', expectedOutput: 'IMPAR\n' }],
      },
      teacher,
    );

    expect(await starter.provisionTeacher(teacher)).toBe(STARTER_QUESTIONS.length - 1);
    const list = await owned(teacher);
    expect(list.total).toBe(STARTER_QUESTIONS.length);
    expect(list.items.filter((item) => item.title === 'Par ou ímpar')).toHaveLength(1);
    expect(await questions.get(mine.id, teacher)).toMatchObject({
      status: 'DRAFT',
      statement: 'Minha própria versão do exercício.',
      testCases: [{ stdin: '1\n' }],
    });
    expect(
      await prisma.question.findUniqueOrThrow({
        where: { id: mine.id },
        select: { starterKey: true },
      }),
    ).toEqual({ starterKey: 'even-or-odd' });
    expect(await starter.provisionTeacher(teacher)).toBe(0);
  });

  it('serializes concurrent provisioning for the same teacher', async () => {
    const teacher = await user('TEACHER');
    const created = await Promise.all([
      starter.provisionTeacher(teacher),
      starter.provisionTeacher(teacher),
      starter.provisionTeacher(teacher),
    ]);
    expect(created.reduce((sum, value) => sum + value, 0)).toBe(STARTER_QUESTIONS.length);
    expect(await prisma.question.count({ where: { authorId: teacher } })).toBe(
      STARTER_QUESTIONS.length,
    );
    expect(await prisma.questionVersion.count({ where: { question: { authorId: teacher } } })).toBe(
      STARTER_QUESTIONS.length,
    );
  });

  it('rolls back the whole teacher when one copy cannot be written, and completes on the next run', async () => {
    const teacher = await user('TEACHER');
    await prisma.$executeRawUnsafe(`CREATE FUNCTION starter_reject_version() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.title = 'Cálculo de IMC' THEN RAISE EXCEPTION 'starter_synthetic_failure'; END IF; RETURN NEW; END $$`);
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER starter_version_failure BEFORE INSERT ON "QuestionVersion" FOR EACH ROW EXECUTE FUNCTION starter_reject_version()`,
    );
    try {
      await expect(starter.provisionTeacher(teacher)).rejects.toThrow();
      expect(await prisma.question.count({ where: { authorId: teacher } })).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER starter_version_failure ON "QuestionVersion"');
      await prisma.$executeRawUnsafe('DROP FUNCTION starter_reject_version()');
    }
    expect(await starter.provisionTeacher(teacher)).toBe(STARTER_QUESTIONS.length);
  });

  it('ignores students and unknown accounts, and provisions every teacher at once', async () => {
    const student = await user('STUDENT');
    expect(await starter.provisionTeacher(student)).toBe(0);
    expect(await starter.provisionTeacher(randomUUID())).toBe(0);

    const first = await user('TEACHER');
    const second = await user('TEACHER');
    const result = await starter.provisionAllTeachers();
    expect(result.teachers).toBeGreaterThanOrEqual(2);
    expect(result.created).toBeGreaterThanOrEqual(2 * STARTER_QUESTIONS.length);
    expect((await owned(first)).total).toBe(STARTER_QUESTIONS.length);
    expect((await owned(second)).total).toBe(STARTER_QUESTIONS.length);
    expect(await prisma.question.count({ where: { authorId: student } })).toBe(0);
    expect(await starter.provisionAllTeachers()).toMatchObject({ created: 0 });
  });

  it('keeps one copy per entry and teacher in the database itself', async () => {
    const teacher = await user('TEACHER');
    await starter.provisionTeacher(teacher);
    await expect(
      prisma.question.create({
        data: {
          authorId: teacher,
          starterKey: 'even-or-odd',
          title: 'Duplicata',
          statement: 'Não deve ser gravada.',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    // Hand-written questions keep NULL and never collide.
    await questions.create(
      { title: 'Outro exercício', statement: 'Exercício sem chave do catálogo.' },
      teacher,
    );
    await questions.create(
      { title: 'Mais um exercício', statement: 'Exercício sem chave do catálogo.' },
      teacher,
    );
  });
});
