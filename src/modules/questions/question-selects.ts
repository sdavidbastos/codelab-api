import type { Prisma } from '../../generated/prisma/client.js';

// Public read model shared by the author's preview and authorized activities.
// Private tests must not be loaded into student-facing read paths.
export const studentVersionSelect = {
  id: true,
  questionId: true,
  number: true,
  publishedAt: true,
  title: true,
  statement: true,
  learningObjective: true,
  inputDescription: true,
  outputDescription: true,
  constraints: true,
  starterCode: true,
  language: true,
  comparisonPolicy: true,
  cpuTimeLimitSeconds: true,
  wallTimeLimitSeconds: true,
  memoryLimitKb: true,
  testCases: {
    where: { visibility: 'PUBLIC' },
    orderBy: { position: 'asc' },
    select: {
      id: true,
      position: true,
      visibility: true,
      stdin: true,
      expectedOutput: true,
      explanation: true,
    },
  },
} satisfies Prisma.QuestionVersionSelect;
