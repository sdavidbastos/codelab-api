import {
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CodeExecution, ExecutionState } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { Judge0Port } from '../../integrations/judge0/judge0.port.js';
import {
  RateLimitService,
  RATE_WINDOW_MS,
  type RateRule,
} from '../rate-limit/rate-limit.service.js';
import { TooManyRequestsException } from '../rate-limit/too-many-requests.exception.js';
import { CreateExecutionDto } from './create-execution.dto.js';

const ACTIVE = [ExecutionState.QUEUED, ExecutionState.RUNNING];
const IN_FLIGHT = [ExecutionState.DISPATCHING, ...ACTIVE];
// One practice execution in flight per account. After inFlightMs an execution
// nobody polled (closed tab) stops blocking its owner. Executor reads happen at
// most once per pollIntervalMs per execution, whatever the client's pace.
export const PRACTICE_QUOTA = {
  inFlightMs: 60_000,
  staleDispatchMs: 15_000,
  pollIntervalMs: 500,
} as const;
export const PRACTICE_LIMIT: RateRule = {
  kind: 'practice-user',
  maximum: 120,
  windowMs: RATE_WINDOW_MS,
  message: 'Limite de execuções de prática atingido. Aguarde antes de executar novamente.',
};

function present(execution: CodeExecution) {
  return {
    id: execution.id,
    state: execution.state,
    language: 'python3' as const,
    result: execution.result,
    errorCode: execution.errorCode,
    createdAt: execution.createdAt,
  };
}

@Injectable()
export class ExecutionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly judge: Judge0Port,
    private readonly limits: RateLimitService,
  ) {}

  async create(input: CreateExecutionDto, userId: string) {
    let id: string | undefined;
    try {
      const languageId = await this.judge.pythonLanguageId();
      const execution = await this.prisma.$transaction(async (tx) => {
        // Serializes this account's submissions. NO KEY UPDATE does not block the
        // foreign-key checks of sessions/enrollments that reference the user.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR NO KEY UPDATE`;
        const now = new Date();
        const running = await tx.codeExecution.findFirst({
          where: {
            userId,
            state: { in: IN_FLIGHT },
            createdAt: { gt: new Date(now.getTime() - PRACTICE_QUOTA.inFlightMs) },
          },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        });
        if (running) {
          throw new TooManyRequestsException(
            'Aguarde a execução anterior terminar antes de executar novamente.',
            running.createdAt.getTime() + PRACTICE_QUOTA.inFlightMs - now.getTime(),
          );
        }
        // Inside the transaction: a rejected request does not keep the increment.
        await this.limits.consume(PRACTICE_LIMIT, userId, now, tx);
        return tx.codeExecution.create({
          data: {
            userId,
            sourceCode: input.sourceCode,
            stdin: input.stdin ?? '',
            expectedOutput: input.expectedOutput,
            languageId,
          },
        });
      });
      id = execution.id;
      const dispatched = await this.judge.submit({
        sourceCode: execution.sourceCode,
        stdin: execution.stdin,
        ...(execution.expectedOutput === null ? {} : { expectedOutput: execution.expectedOutput }),
        languageId,
      });
      const updated = await this.prisma.codeExecution.update({
        where: { id },
        data:
          dispatched.kind === 'submitted'
            ? { state: 'QUEUED', judgeToken: dispatched.token }
            : dispatched.kind === 'rejected'
              ? { state: 'REJECTED', errorCode: 'EXECUTOR_REJECTED' }
              : { state: 'DISPATCH_UNCERTAIN', errorCode: 'DISPATCH_UNCERTAIN' },
      });
      return present(updated);
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException(
        {
          message: 'Não foi possível registrar a execução. Não reenvie automaticamente.',
          ...(id ? { executionId: id } : {}),
        },
        { cause: error },
      );
    }
  }

  async get(id: string, userId: string) {
    try {
      // Owner only: another account's identifier is indistinguishable from an unknown one.
      const execution = await this.prisma.codeExecution.findFirst({ where: { id, userId } });
      if (!execution) throw new NotFoundException('Execução não encontrada.');
      const now = new Date();
      if (
        execution.state === 'DISPATCHING' &&
        now.getTime() - execution.createdAt.getTime() > PRACTICE_QUOTA.staleDispatchMs
      ) {
        await this.prisma.codeExecution.updateMany({
          where: { id, state: 'DISPATCHING' },
          data: { state: 'DISPATCH_UNCERTAIN', errorCode: 'DISPATCH_UNCERTAIN' },
        });
      } else if (ACTIVE.some((state) => state === execution.state) && execution.judgeToken) {
        const claimed = await this.prisma.codeExecution.updateMany({
          where: { id, state: { in: ACTIVE }, nextPollAt: { lte: now } },
          data: { nextPollAt: new Date(now.getTime() + PRACTICE_QUOTA.pollIntervalMs) },
        });
        if (claimed.count) {
          const polled = await this.judge.poll(execution.judgeToken);
          if (polled.kind === 'running') {
            await this.prisma.codeExecution.updateMany({
              where: { id, state: 'QUEUED' },
              data: { state: 'RUNNING' },
            });
          } else if (polled.kind === 'completed') {
            await this.prisma.codeExecution.updateMany({
              where: { id, state: { in: ACTIVE } },
              data: { state: 'COMPLETED', result: polled.result },
            });
          } else if (polled.kind === 'error') {
            await this.prisma.codeExecution.updateMany({
              where: { id, state: { in: ACTIVE } },
              data: { state: 'ERROR', errorCode: 'EXECUTOR_ERROR' },
            });
          }
        }
      }
      const current = await this.prisma.codeExecution.findUniqueOrThrow({ where: { id } });
      return present(current);
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível consultar a execução.', {
        cause: error,
      });
    }
  }
}
