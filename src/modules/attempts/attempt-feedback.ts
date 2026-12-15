import { caseCategory } from './attempt-consolidation.js';

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export function storedStatusId(value: unknown): unknown {
  return record(value) && record(value.status) ? value.status.id : null;
}
const MESSAGES = {
  OPERATIONAL:
    'A avaliação está incompleta por uma ocorrência operacional. Este resultado não representa reprovação.',
  NOT_DISPATCHED: 'A tentativa foi registrada, mas ainda não foi enviada para avaliação.',
  PROCESSING: 'A avaliação ainda está pendente. Consulte novamente para acompanhar o resultado.',
  PROGRAM_ERROR:
    'Revise a sintaxe, a leitura dos dados e as operações do programa. Use os exemplos públicos para depurar.',
  TIME_LIMIT: 'Revise repetições e condições de parada. O programa excedeu o tempo disponível.',
  WRONG_ANSWER:
    'Compare o resultado com os exemplos públicos e revise o formato da saída e os casos previstos no enunciado.',
  ACCEPTED:
    'Todos os casos avaliados foram aceitos. Isso indica correção funcional nessas entradas, sem atribuir nota oficial.',
} as const;
export function feedbackMessage(category: keyof typeof MESSAGES) {
  return MESSAGES[category];
}

interface FeedbackCase {
  id: string;
  position: number;
  visibility: 'PUBLIC' | 'HIDDEN';
  stdin: string;
  expectedOutput: string;
  explanation: string;
  results: { state: string; result: unknown; updatedAt: Date }[];
}
function output(value: unknown): string | null {
  return typeof value === 'string' && Buffer.from(value, 'utf8').toString('utf8') === value
    ? value.slice(0, 65536)
    : null;
}
export function projectCaseFeedback(
  cases: readonly FeedbackCase[],
  privateAccess: boolean,
  observedAt: Date,
) {
  return cases
    .filter((item) => privateAccess || item.visibility === 'PUBLIC')
    .map((item, index) => {
      const result = item.results.length === 1 ? item.results[0] : undefined;
      const category = caseCategory(
        result ? { ...result, statusId: storedStatusId(result.result) } : undefined,
        observedAt,
      );
      const payload =
        result?.state === 'COMPLETED' && category !== 'OPERATIONAL' && record(result.result)
          ? result.result
          : null;
      return {
        testCaseId: item.id,
        position: privateAccess ? item.position : index + 1,
        visibility: item.visibility,
        stdin: item.stdin,
        expectedOutput: item.expectedOutput,
        explanation: item.explanation,
        category,
        statusId: payload ? storedStatusId(payload) : null,
        stdout: payload ? output(payload.stdout) : null,
        stderr: payload ? output(payload.stderr) : null,
        compileOutput: payload ? output(payload.compileOutput) : null,
        time:
          payload &&
          typeof payload.time === 'string' &&
          /^\d+(\.\d+)?$/.test(payload.time) &&
          Number.isFinite(Number(payload.time))
            ? payload.time
            : null,
        memory:
          payload &&
          typeof payload.memory === 'number' &&
          Number.isSafeInteger(payload.memory) &&
          payload.memory >= 0
            ? payload.memory
            : null,
        outputTruncated: payload
          ? payload.outputTruncated === true ||
            ['stdout', 'stderr', 'compileOutput'].some(
              (key) => typeof payload[key] === 'string' && payload[key].length > 65536,
            )
          : false,
      };
    });
}
