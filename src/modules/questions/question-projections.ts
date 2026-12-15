import { TEXT_COMPARISON_DESCRIPTION, type TextComparisonPolicy } from './comparison-policy.js';

interface StudentVersionSource {
  id: string;
  questionId: string;
  number: number;
  title: string;
  statement: string;
  learningObjective: string;
  inputDescription: string;
  outputDescription: string;
  constraints: string;
  starterCode: string;
  language: string;
  comparisonPolicy: TextComparisonPolicy;
  cpuTimeLimitSeconds: number;
  wallTimeLimitSeconds: number;
  memoryLimitKb: number;
  publishedAt: Date;
  testCases: readonly {
    id: string;
    visibility: 'PUBLIC' | 'HIDDEN';
    stdin: string;
    expectedOutput: string;
    explanation: string;
  }[];
}

// Allowlist, never serialize a stored version wholesale. This projection is also
// used by B09 after activity/membership authorization; it grants no access itself.
export function studentQuestionVersion(version: StudentVersionSource) {
  return {
    id: version.id,
    questionId: version.questionId,
    number: version.number,
    title: version.title,
    statement: version.statement,
    learningObjective: version.learningObjective,
    inputDescription: version.inputDescription,
    outputDescription: version.outputDescription,
    constraints: version.constraints,
    starterCode: version.starterCode,
    language: version.language,
    comparisonPolicy: version.comparisonPolicy,
    comparisonDescription: TEXT_COMPARISON_DESCRIPTION,
    cpuTimeLimitSeconds: version.cpuTimeLimitSeconds,
    wallTimeLimitSeconds: version.wallTimeLimitSeconds,
    memoryLimitKb: version.memoryLimitKb,
    publishedAt: version.publishedAt,
    testCases: version.testCases
      .filter((item) => item.visibility === 'PUBLIC')
      .map((item, index) => ({
        id: item.id,
        position: index + 1,
        stdin: item.stdin,
        expectedOutput: item.expectedOutput,
        explanation: item.explanation,
      })),
  };
}
