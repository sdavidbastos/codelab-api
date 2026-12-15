import {
  compareTextOutput,
  normalizeTextOutput,
  TEXT_COMPARISON_POLICY as policy,
} from '../src/modules/questions/output-comparison.js';
import { studentQuestionVersion } from '../src/modules/questions/question-projections.js';

describe('B08 versioned text comparison (no executor)', () => {
  it.each([
    ['', '', true],
    ['\n\r\n \t', '', true],
    ['Olá\n7  \n\n', 'Olá  \n7\n', true],
    ['7\r\n', '7\n', true],
    ['7\r', '7', true],
    ['7\t\v\f\0', '7', true],
    ['1\n\n2', '1\n2', false],
    [' 7', '7', false],
    ['a  b', 'a b', false],
    ['7.0', '7', false],
    ['07', '7', false],
    ['+7', '7', false],
    ['1e3', '1000', false],
    ['Olá', 'olá', false],
    ['a\u0301', 'á', false],
    ['7\u00a0', '7', false],
    ['7\u2003', '7', false],
    ['7\u0085', '7', false],
    ['a\rb', 'a\nb', false],
    ['a\tb', 'a b', false],
    ['ação 👩🏽‍💻\n', 'ação 👩🏽‍💻', true],
    ['Debug: 7\n', '7\n', false],
  ])('compares actual %j and expected %j as %s', (actual, expected, accepted) => {
    expect(compareTextOutput(actual, expected, policy)).toBe(accepted);
  });
  it('preserves source output and rejects an unsupported runtime policy rather than silently guessing', () => {
    const original = ' Olá  \n7  \n\n';
    expect(normalizeTextOutput(original, policy)).toBe(' Olá\n7');
    expect(original).toBe(' Olá  \n7  \n\n');
    // Exercise a malformed stored/runtime value at the boundary without weakening the API type.
    expect(() => Reflect.apply(normalizeTextOutput, undefined, ['7', 'unknown'])).toThrow(
      'Política de comparação não suportada.',
    );
  });
});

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
