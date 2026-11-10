import { HttpException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { CodeExecution, ExecutionState } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { Judge0Port } from '../../integrations/judge0/judge0.port.js';
import { CreateExecutionDto } from './create-execution.dto.js';

const ACTIVE = [ExecutionState.QUEUED, ExecutionState.RUNNING];
function present(execution: CodeExecution) {
  return { id: execution.id, state: execution.state, language: 'python3' as const,
    result: execution.result, errorCode: execution.errorCode, createdAt: execution.createdAt };
}

@Injectable()
export class ExecutionsService {
  constructor(private readonly prisma: PrismaService, private readonly judge: Judge0Port) {}

  async create(input: CreateExecutionDto) {
    let id: string | undefined;
    try {
      const languageId = await this.judge.pythonLanguageId();
      const execution = await this.prisma.codeExecution.create({ data: {
        sourceCode: input.sourceCode, stdin: input.stdin ?? '', expectedOutput: input.expectedOutput, languageId,
      } });
      id = execution.id;
      const dispatched = await this.judge.submit({
        sourceCode: execution.sourceCode, stdin: execution.stdin,
        ...(execution.expectedOutput === null ? {} : { expectedOutput: execution.expectedOutput }), languageId,
      });
      const updated = await this.prisma.codeExecution.update({ where: { id }, data:
        dispatched.kind === 'submitted' ? { state: 'QUEUED', judgeToken: dispatched.token }
          : dispatched.kind === 'rejected' ? { state: 'REJECTED', errorCode: 'EXECUTOR_REJECTED' }
            : { state: 'DISPATCH_UNCERTAIN', errorCode: 'DISPATCH_UNCERTAIN' },
      });
      return present(updated);
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException({ message: 'Não foi possível registrar a execução. Não reenvie automaticamente.', ...(id ? { executionId: id } : {}) });
    }
  }

  async get(id: string) {
    try {
      const execution = await this.prisma.codeExecution.findUnique({ where: { id } });
      if (!execution) throw new NotFoundException('Execução não encontrada.');
      if (execution.state === 'DISPATCHING' && Date.now() - execution.createdAt.getTime() > 15000) {
        await this.prisma.codeExecution.updateMany({ where: { id, state: 'DISPATCHING' },
          data: { state: 'DISPATCH_UNCERTAIN', errorCode: 'DISPATCH_UNCERTAIN' } });
      } else if (ACTIVE.some(state => state === execution.state) && execution.judgeToken) {
        const polled = await this.judge.poll(execution.judgeToken);
        if (polled.kind === 'running') {
          await this.prisma.codeExecution.updateMany({ where: { id, state: 'QUEUED' }, data: { state: 'RUNNING' } });
        } else if (polled.kind === 'completed') {
          await this.prisma.codeExecution.updateMany({ where: { id, state: { in: ACTIVE } },
            data: { state: 'COMPLETED', result: polled.result } });
        } else if (polled.kind === 'error') {
          await this.prisma.codeExecution.updateMany({ where: { id, state: { in: ACTIVE } },
            data: { state: 'ERROR', errorCode: 'EXECUTOR_ERROR' } });
        }
      }
      const current = await this.prisma.codeExecution.findUniqueOrThrow({ where: { id } });
      return present(current);
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível consultar a execução.');
    }
  }
}
