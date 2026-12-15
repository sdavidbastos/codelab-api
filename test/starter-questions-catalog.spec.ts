import 'reflect-metadata';
import { CreateQuestionDto } from '../src/modules/questions/question.dto.js';
import { STARTER_QUESTIONS } from '../src/modules/starter-questions/starter-questions.catalog.js';
import { createInputValidationPipe } from '../src/setup-http.js';

// Independent oracles for the catalog's expected outputs. They mirror what a correct student
// program prints; the inputs avoid exact rounding ties, where toFixed and Python's format differ.
const numbers = (stdin: string) => stdin.trim().split(/\s+/).map(Number);
const ORACLES: Record<string, (stdin: string) => string> = {
  'celsius-fahrenheit': (stdin) => ((numbers(stdin)[0] * 9) / 5 + 32).toFixed(1),
  'triangle-area': (stdin) => {
    const [base, height] = numbers(stdin);
    return ((base * height) / 2).toFixed(2);
  },
  'average-of-three': (stdin) => {
    const [a, b, c] = numbers(stdin);
    return ((a + b + c) / 3).toFixed(1);
  },
  'body-mass-index': (stdin) => {
    const [weight, height] = numbers(stdin);
    return (weight / height ** 2).toFixed(2);
  },
  'even-or-odd': (stdin) => (numbers(stdin)[0] % 2 === 0 ? 'PAR' : 'IMPAR'),
  'seconds-to-hms': (stdin) => {
    const total = numbers(stdin)[0];
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${Math.floor(total / 3600)}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  },
};

describe('Starter question catalog (no database)', () => {
  it('has stable, unique keys and titles, each with an oracle', () => {
    const keys = STARTER_QUESTIONS.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(STARTER_QUESTIONS.map((item) => item.question.title)).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    expect(keys.every((key) => key.length <= 64)).toBe(true);
    expect(Object.keys(ORACLES).sort()).toEqual([...keys].sort());
  });

  it.each(STARTER_QUESTIONS.map((item) => [item.key, item.question] as const))(
    '%s passes the API validation and publication rules',
    async (_key, question) => {
      const dto: CreateQuestionDto = await createInputValidationPipe().transform(question, {
        type: 'body',
        metatype: CreateQuestionDto,
      });
      const cases = dto.testCases ?? [];
      expect(cases.length).toBeGreaterThan(0);
      expect(cases.length).toBeLessThanOrEqual(20);
      expect(new Set(cases.map((item) => item.stdin)).size).toBe(cases.length);
      expect(cases.some((item) => item.visibility === 'PUBLIC')).toBe(true);
      expect(cases.some((item) => item.visibility === 'HIDDEN')).toBe(true);
      // Visibility is explicit on every case, so a later revision never inherits a default by accident.
      expect(cases.every((item) => item.visibility !== undefined)).toBe(true);
      expect(dto.comparisonPolicy).toBe('judge0_text_rstrip_v1');
    },
  );

  // Titles name the case by position only: hidden inputs and outputs never reach the test report.
  it.each(
    STARTER_QUESTIONS.flatMap(({ key, question }) =>
      (question.testCases ?? []).map(
        (item, index) => [key, index + 1, item.stdin, item.expectedOutput] as const,
      ),
    ),
  )(
    '%s: case %i expects exactly what a correct program prints',
    (key, _position, stdin, expectedOutput) => {
      expect(stdin.endsWith('\n')).toBe(true);
      expect(expectedOutput).toBe(`${ORACLES[key](stdin)}\n`);
    },
  );
});
