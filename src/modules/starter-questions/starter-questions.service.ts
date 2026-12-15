import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { createInputValidationPipe } from '../../setup-http.js';
import { CreateQuestionDto } from '../questions/question.dto.js';
import { QuestionsService } from '../questions/questions.service.js';
import { STARTER_QUESTIONS, type StarterQuestion } from './starter-questions.catalog.js';

export interface StarterProvisioning {
  teachers: number;
  created: number;
}

/**
 * Gives teachers their own published copy of every starter question.
 *
 * Copies are ordinary questions authored by the teacher, so authorship, hidden-case privacy and
 * activity rules apply unchanged. Provisioning is idempotent: a copy is recognized by its
 * starterKey (kept through renames and new versions), and a question the teacher already has
 * with the same title is adopted instead of duplicated. Run by the CLI, never by HTTP requests.
 */
@Injectable()
export class StarterQuestionsService {
  private catalog?: Promise<StarterQuestion[]>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly questions: QuestionsService,
  ) {}

  /** The catalog passes the same validation and normalization as POST /api/questions. */
  private validatedCatalog(): Promise<StarterQuestion[]> {
    this.catalog ??= Promise.all(
      STARTER_QUESTIONS.map(async ({ key, question }) => ({
        key,
        question: (await createInputValidationPipe().transform(question, {
          type: 'body',
          metatype: CreateQuestionDto,
        })) as CreateQuestionDto,
      })),
    );
    return this.catalog;
  }

  /** Returns how many copies were created; 0 when the user is not a teacher or already has them all. */
  async provisionTeacher(teacherId: string): Promise<number> {
    const catalog = await this.validatedCatalog();
    return this.prisma.$transaction(
      async (tx) => {
        // Serializes concurrent provisioning for this teacher and re-checks the role under the lock.
        const teacher = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "User" WHERE "id" = ${teacherId}::uuid AND "role" = 'TEACHER' FOR NO KEY UPDATE`;
        if (!teacher.length) return 0;
        const owned = await tx.question.findMany({
          where: {
            authorId: teacherId,
            OR: [
              { starterKey: { in: catalog.map((item) => item.key) } },
              { starterKey: null, title: { in: catalog.map((item) => item.question.title) } },
            ],
          },
          select: { id: true, title: true, starterKey: true },
        });
        let created = 0;
        for (const { key, question } of catalog) {
          if (owned.some((item) => item.starterKey === key)) continue;
          const sameTitle = owned.find(
            (item) => item.starterKey === null && item.title === question.title,
          );
          if (sameTitle) {
            // The teacher already has an exercise with this title: mark it instead of adding a twin.
            await tx.question.update({ where: { id: sameTitle.id }, data: { starterKey: key } });
            sameTitle.starterKey = key;
            continue;
          }
          await this.questions.createPublishedIn(tx, question, teacherId, key);
          created += 1;
        }
        return created;
      },
      { timeout: 30_000 },
    );
  }

  async provisionAllTeachers(): Promise<StarterProvisioning> {
    const teachers = await this.prisma.user.findMany({
      where: { role: 'TEACHER' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    let created = 0;
    for (const { id } of teachers) created += await this.provisionTeacher(id);
    return { teachers: teachers.length, created };
  }
}
