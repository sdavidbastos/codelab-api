export type DispatchResult =
  | { kind: 'submitted'; token: string }
  | { kind: 'rejected' }
  | { kind: 'uncertain' };

// Internal engine data. Hidden-case output must never be passed directly to a
// student response: a program can echo its own private stdin in any diagnostic.
export type ExecutionResult = {
  status: { id: number; description: string };
  stdout: string | null;
  stderr: string | null;
  compileOutput: string | null;
  time: string | null;
  memory: number | null;
  outputTruncated: boolean;
};
export type PollResult =
  | { kind: 'queued' | 'running' }
  | { kind: 'completed'; result: ExecutionResult }
  | { kind: 'error' };

export interface SubmissionLimits {
  cpuTimeLimitSeconds: number;
  wallTimeLimitSeconds: number;
  memoryLimitKb: number;
}
export interface TrustedSubmission {
  sourceCode: string;
  stdin: string;
  expectedOutput?: string;
  languageId: number;
  // Constructed from the authorized immutable version, never a student DTO.
  // E01 omits this and retains its original fixed practice limits.
  limits?: SubmissionLimits;
}
export interface BatchSubmission {
  id: string;
  submission: TrustedSubmission;
}
export interface BatchToken {
  id: string;
  token: string;
}
export interface BatchDispatchResult {
  id: string;
  outcome: DispatchResult;
}
export interface BatchPollResult extends BatchToken {
  // Unavailable means this read did not establish a result; retain its token
  // and consult again. It does not authorize resending a submission.
  outcome: PollResult | { kind: 'unavailable' };
}

export abstract class Judge0Port {
  abstract version(): Promise<string>;
  abstract pythonLanguageId(): Promise<number>;
  abstract submit(input: TrustedSubmission): Promise<DispatchResult>;
  abstract poll(token: string): Promise<PollResult>;
  abstract submitBatch(items: readonly BatchSubmission[]): Promise<BatchDispatchResult[]>;
  abstract pollBatch(items: readonly BatchToken[]): Promise<BatchPollResult[]>;
}
