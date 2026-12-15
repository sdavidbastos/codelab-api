import type { PrismaService } from '../../src/database/prisma.service.js';

// Fixture teardown only, after each suite's TEST_DATABASE_URL validation.
export async function deleteQuestionFixtures(prisma: PrismaService, ids: string[]): Promise<void> {
  if (process.env.NODE_ENV !== 'test') throw new Error('Fixture cleanup requires test mode');
  await prisma.$transaction(async (tx) => {
    await tx.questionVersionTestCase.deleteMany({
      where: { questionVersion: { questionId: { in: ids } } },
    });
    await tx.questionVersion.deleteMany({ where: { questionId: { in: ids } } });
    await tx.question.deleteMany({ where: { id: { in: ids } } });
  });
}
