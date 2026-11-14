import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  CreateQuestionDto,
  ListQuestionsDto,
  QuestionTestCaseDto,
  UpdateQuestionDto,
} from './question.dto.js';

const questionSelect = {
  id: true,
  title: true,
  statement: true,
  learningObjective: true,
  inputDescription: true,
  outputDescription: true,
  constraints: true,
  starterCode: true,
  language: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  publishedAt: true,
  testCases: {
    orderBy: { position: 'asc' },
    select: { id: true, position: true, stdin: true, expectedOutput: true, explanation: true },
  },
} satisfies Prisma.QuestionSelect;

function casesData(cases: QuestionTestCaseDto[]) {
  const inputs = new Set<string>();
  return cases.map((item, index) => {
    if (inputs.has(item.stdin))
      throw new BadRequestException('Não repita a mesma entrada em dois casos de teste.');
    inputs.add(item.stdin);
    return {
      position: index + 1,
      stdin: item.stdin,
      expectedOutput: item.expectedOutput,
      explanation: item.explanation ?? '',
    };
  });
}

@Injectable()
export class QuestionsService {
  constructor(private readonly prisma: PrismaService) {}

  private async safe<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível acessar o cadastro de questões.');
    }
  }

  create(input: CreateQuestionDto, authorId: string) {
    return this.safe(async () => {
      const testCases = casesData(input.testCases ?? []);
      return this.prisma.question.create({
        data: {
          authorId,
          title: input.title,
          statement: input.statement,
          learningObjective: input.learningObjective,
          inputDescription: input.inputDescription,
          outputDescription: input.outputDescription,
          constraints: input.constraints,
          starterCode: input.starterCode,
          language: 'python3',
          status: 'DRAFT',
          testCases: { create: testCases },
        },
        select: questionSelect,
      });
    });
  }

  list(query: ListQuestionsDto, authorId: string) {
    return this.safe(async () => {
      const where: Prisma.QuestionWhereInput = {
        authorId,
        status: query.status,
        ...(query.search ? { title: { contains: query.search, mode: 'insensitive' } } : {}),
      };
      const [rows, total] = await this.prisma.$transaction([
        this.prisma.question.findMany({
          where,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            title: true,
            language: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            publishedAt: true,
            _count: { select: { testCases: true } },
          },
        }),
        this.prisma.question.count({ where }),
      ]);
      return {
        items: rows.map(({ _count, ...row }) => ({ ...row, testCaseCount: _count.testCases })),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  get(id: string, authorId: string) {
    return this.safe(async () => {
      const question = await this.prisma.question.findUnique({
        where: { id, authorId },
        select: questionSelect,
      });
      if (!question) throw new NotFoundException('Questão não encontrada.');
      return question;
    });
  }

  update(id: string, input: UpdateQuestionDto, authorId: string) {
    return this.safe(async () => {
      if (!Object.values(input).some((value) => value !== undefined))
        throw new BadRequestException('Informe ao menos um campo para atualizar.');
      const testCases = input.testCases === undefined ? undefined : casesData(input.testCases);
      return this.prisma.$transaction(async (tx) => {
        // UPDATE locks the parent before changing cases and serializes publication.
        const changed = await tx.question.updateMany({
          where: { id, authorId, status: 'DRAFT' },
          data: {
            title: input.title,
            statement: input.statement,
            learningObjective: input.learningObjective,
            inputDescription: input.inputDescription,
            outputDescription: input.outputDescription,
            constraints: input.constraints,
            starterCode: input.starterCode,
            updatedAt: new Date(),
          },
        });
        if (!changed.count) {
          if (!(await tx.question.findUnique({ where: { id, authorId }, select: { id: true } })))
            throw new NotFoundException('Questão não encontrada.');
          throw new ConflictException(
            'Uma questão publicada não pode ser alterada. Crie um novo rascunho.',
          );
        }
        if (testCases !== undefined) {
          await tx.questionTestCase.deleteMany({ where: { questionId: id } });
          if (testCases.length)
            await tx.questionTestCase.createMany({
              data: testCases.map((item) => ({ ...item, questionId: id })),
            });
        }
        return tx.question.findUniqueOrThrow({ where: { id, authorId }, select: questionSelect });
      });
    });
  }

  publish(id: string, authorId: string) {
    return this.safe(() =>
      this.prisma.$transaction(async (tx) => {
        const locked = await tx.question.updateMany({
          where: { id, authorId, status: 'DRAFT' },
          data: { updatedAt: new Date() },
        });
        const question = await tx.question.findUnique({ where: { id, authorId }, select: questionSelect });
        if (!question) throw new NotFoundException('Questão não encontrada.');
        if (!locked.count) return question; // Already published: idempotent, unchanged.
        if (!question.testCases.length)
          throw new ConflictException('Adicione ao menos um caso de teste antes de publicar.');
        return tx.question.update({
          where: { id, authorId },
          data: { status: 'PUBLISHED', publishedAt: new Date() },
          select: questionSelect,
        });
      }),
    );
  }

  remove(id: string, authorId: string) {
    return this.safe(async () => {
      const deleted = await this.prisma.question.deleteMany({ where: { id, authorId, status: 'DRAFT' } });
      if (!deleted.count) {
        if (!(await this.prisma.question.findUnique({ where: { id, authorId }, select: { id: true } })))
          throw new NotFoundException('Questão não encontrada.');
        throw new ConflictException('Uma questão publicada não pode ser excluída.');
      }
    });
  }
}
