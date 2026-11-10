export type DispatchResult =
  | { kind: 'submitted'; token: string }
  | { kind: 'rejected' }
  | { kind: 'uncertain' };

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

export interface TrustedSubmission {
  sourceCode: string;
  stdin: string;
  expectedOutput?: string;
  languageId: number;
}

export abstract class Judge0Port {
  abstract pythonLanguageId(): Promise<number>;
  abstract submit(input: TrustedSubmission): Promise<DispatchResult>;
  abstract poll(token: string): Promise<PollResult>;
}
