import { TEXT_COMPARISON_POLICY as policy } from '../src/modules/questions/comparison-policy.js';
import { studentQuestionVersion } from '../src/modules/questions/question-projections.js';

describe('B08 student projection allowlist', () => {
  it('drops hidden cases, engine fields and positional gaps, even when handed a full private source', () => {
    const source = {
      id: 'version',
      questionId: 'question',
      number: 1,
      title: 'Exercício',
      statement: 'Um contrato público.',
      learningObjective: '',
      inputDescription: '',
      outputDescription: '',
      constraints: '',
      starterCode: '',
      language: 'python3',
      comparisonPolicy: policy,
      cpuTimeLimitSeconds: 2,
      wallTimeLimitSeconds: 5,
      memoryLimitKb: 128000,
      publishedAt: new Date(),
      authorId: 'PRIVATE',
      judgeToken: 'PRIVATE',
      stdout: 'PRIVATE',
      stderr: 'PRIVATE',
      compile_output: 'PRIVATE',
      message: 'PRIVATE',
      testCases: [
        {
          id: 'hidden-id',
          visibility: 'HIDDEN' as const,
          stdin: 'PRIVATE',
          expectedOutput: 'PRIVATE',
          explanation: 'PRIVATE',
          stdout: 'PRIVATE',
          stderr: 'PRIVATE',
        },
        {
          id: 'public-id',
          visibility: 'PUBLIC' as const,
          position: 2,
          stdin: '',
          expectedOutput: '',
          explanation: 'Exemplo público',
          judgeToken: 'PRIVATE',
        },
      ],
    } as const;
    const response = studentQuestionVersion(source);
    expect(response.testCases).toEqual([
      {
        id: 'public-id',
        position: 1,
        stdin: '',
        expectedOutput: '',
        explanation: 'Exemplo público',
      },
    ]);
    expect(JSON.stringify(response)).not.toContain('PRIVATE');
    expect(JSON.stringify(response)).not.toContain('hidden-id');
    expect(response.comparisonPolicy).toBe(policy);
    expect(response.comparisonDescription).toContain('Não há tolerância numérica');
    expect(source.testCases).toHaveLength(2);
  });
});
