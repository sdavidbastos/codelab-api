import type { PollResult, TrustedSubmission } from './judge0.port.js';

export const EXECUTION_LIMITS = Object.freeze({
  cpu_time_limit: 2,
  wall_time_limit: 5,
  memory_limit: 128000,
  max_file_size: 1024,
  max_processes_and_or_threads: 20,
  number_of_runs: 1,
  enable_network: false,
});
export const MAX_BATCH_SIZE = 20;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const isToken = (value: unknown): value is string =>
  typeof value === 'string' && UUID.test(value);
export const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' &&
  value.length <= max &&
  Buffer.from(value, 'utf8').toString('utf8') === value;

export function validSubmission(value: TrustedSubmission): boolean {
  if (
    !record(value) ||
    !text(value.sourceCode, 20000) ||
    !/\S/u.test(value.sourceCode) ||
    !text(value.stdin, 10000) ||
    (value.expectedOutput !== undefined && !text(value.expectedOutput, 10000)) ||
    !integer(value.languageId, 1, 2147483647)
  )
    return false;
  const limits = value.limits;
  return (
    limits === undefined ||
    (record(limits) &&
      integer(limits.cpuTimeLimitSeconds, 1, 2) &&
      integer(limits.wallTimeLimitSeconds, limits.cpuTimeLimitSeconds, 5) &&
      integer(limits.memoryLimitKb, 16384, 128000))
  );
}
export function submissionPayload(input: TrustedSubmission) {
  return {
    source_code: Buffer.from(input.sourceCode, 'utf8').toString('base64'),
    stdin: Buffer.from(input.stdin, 'utf8').toString('base64'),
    ...(input.expectedOutput === undefined
      ? {}
      : { expected_output: Buffer.from(input.expectedOutput, 'utf8').toString('base64') }),
    language_id: input.languageId,
    ...EXECUTION_LIMITS,
    ...(input.limits === undefined
      ? {}
      : {
          cpu_time_limit: input.limits.cpuTimeLimitSeconds,
          wall_time_limit: input.limits.wallTimeLimitSeconds,
          memory_limit: input.limits.memoryLimitKb,
        }),
  };
}
export function assertBatch(items: readonly { id: string }[]): void {
  // Checked as unknown: Array.isArray would otherwise widen a readonly array to any[].
  const list: unknown = items;
  if (
    !Array.isArray(list) ||
    items.length < 1 ||
    items.length > MAX_BATCH_SIZE ||
    items.some((item) => !record(item) || !text(item.id, 128) || !item.id.trim()) ||
    new Set(items.map((item) => item.id)).size !== items.length
  )
    throw new TypeError('Invalid executor batch.');
}

const DESCRIPTIONS: Record<number, string> = {
  3: 'Accepted',
  4: 'Wrong Answer',
  5: 'Time Limit Exceeded',
  6: 'Compilation Error',
  7: 'Runtime Error (SIGSEGV)',
  8: 'Runtime Error (SIGXFSZ)',
  9: 'Runtime Error (SIGFPE)',
  10: 'Runtime Error (SIGABRT)',
  11: 'Runtime Error (NZEC)',
  12: 'Runtime Error (Other)',
  14: 'Exec Format Error',
};
function decode(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error('Invalid encoded output');
  const compact = value.replace(/[\r\n\t ]/g, '');
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(compact))
    throw new Error('Invalid Base64');
  const bytes = Buffer.from(compact, 'base64');
  if (bytes.toString('base64') !== compact) throw new Error('Invalid Base64');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}
export function pollResult(body: unknown): PollResult {
  if (
    !record(body) ||
    !record(body.status) ||
    typeof body.status.id !== 'number' ||
    !Number.isSafeInteger(body.status.id)
  )
    throw new Error('Invalid executor status');
  const id = body.status.id;
  if (id === 1) return { kind: 'queued' };
  if (id === 2) return { kind: 'running' };
  if (!Object.hasOwn(DESCRIPTIONS, id)) return { kind: 'error' };
  const stdout = decode(body.stdout);
  const stderr = decode(body.stderr);
  const compileOutput = decode(body.compile_output);
  if (
    body.time !== null &&
    (typeof body.time !== 'string' ||
      !/^\d+(\.\d+)?$/.test(body.time) ||
      !Number.isFinite(Number(body.time)))
  )
    throw new Error('Invalid executor time');
  if (body.memory !== null && !integer(body.memory, 0, Number.MAX_SAFE_INTEGER))
    throw new Error('Invalid executor memory');
  const outputTruncated = [stdout, stderr, compileOutput].some(
    (value) => value !== null && value.length > 65536,
  );
  return {
    kind: 'completed',
    result: {
      status: { id, description: DESCRIPTIONS[id] },
      stdout: stdout?.slice(0, 65536) ?? null,
      stderr: stderr?.slice(0, 65536) ?? null,
      compileOutput: compileOutput?.slice(0, 65536) ?? null,
      time: body.time,
      memory: body.memory,
      outputTruncated,
    },
  };
}
// The fork returns ActiveModel validation errors per rejected item. Unknown
// objects (including a generic error string) do not prove non-acceptance.
const VALIDATION_FIELDS = new Set([
  'source_code',
  'language_id',
  'stdin',
  'expected_output',
  'number_of_runs',
  'cpu_time_limit',
  'cpu_extra_time',
  'wall_time_limit',
  'memory_limit',
  'stack_limit',
  'max_processes_and_or_threads',
  'enable_per_process_and_thread_time_limit',
  'enable_per_process_and_thread_memory_limit',
  'max_file_size',
  'compiler_options',
  'command_line_arguments',
  'callback_url',
  'additional_files',
  'enable_network',
]);
export function validationErrors(value: unknown): boolean {
  return (
    record(value) &&
    Object.keys(value).length > 0 &&
    Object.entries(value).every(
      ([key, errors]) =>
        VALIDATION_FIELDS.has(key) &&
        Array.isArray(errors) &&
        errors.length > 0 &&
        errors.every((error) => typeof error === 'string'),
    )
  );
}
