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
  QuestionPaginationDto,
  QuestionTestCaseDto,
  UpdateQuestionDto,
} from './question.dto.js';
import { studentQuestionVersion } from './question-projections.js';
import { studentVersionSelect } from './question-selects.js';

const contentSelect = {
  title: true,
  statement: true,
  learningObjective: true,
  inputDescription: true,
  outputDescription: true,
  constraints: true,
  starterCode: true,
  language: true,
  comparisonPolicy: true,
  cpuTimeLimitSeconds: true,
  wallTimeLimitSeconds: true,
  memoryLimitKb: true,
} satisfies Prisma.QuestionSelect;
const caseSelect = {
  id: true,
  position: true,
  stdin: true,
  expectedOutput: true,
  explanation: true,
  visibility: true,
} as const;
const questionSelect = {
  ...contentSelect,
  id: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  publishedAt: true,
  latestVersionNumber: true,
  testCases: { orderBy: { position: 'asc' }, select: caseSelect },
} satisfies Prisma.QuestionSelect;
const versionSelect = {
  ...contentSelect,
  id: true,
  questionId: true,
  number: true,
  publishedAt: true,
  testCases: { orderBy: { position: 'asc' }, select: caseSelect },
} satisfies Prisma.QuestionVersionSelect;

type Content = Prisma.QuestionGetPayload<{ select: typeof contentSelect }>;
function publishedContent(question: Content): Content {
  return {
    title: question.title,
    statement: question.statement,
    learningObjective: question.learningObjective,
    inputDescription: question.inputDescription,
    outputDescription: question.outputDescription,
    constraints: question.constraints,
    starterCode: question.starterCode,
    language: question.language,
    comparisonPolicy: question.comparisonPolicy,
    cpuTimeLimitSeconds: question.cpuTimeLimitSeconds,
    wallTimeLimitSeconds: question.wallTimeLimitSeconds,
    memoryLimitKb: question.memoryLimitKb,
  };
}
function validateLimits(cpu: number, wall: number): void {
  if (wall < cpu)
    throw new BadRequestException(
      'O limite de tempo de parede deve ser maior ou igual ao limite de CPU.',
    );
}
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
      visibility: item.visibility ?? 'PUBLIC',
    };
  });
}
function draftData(input: CreateQuestionDto, authorId: string) {
  validateLimits(input.cpuTimeLimitSeconds ?? 2, input.wallTimeLimitSeconds ?? 5);
  return {
    authorId,
    title: input.title,
    statement: input.statement,
    learningObjective: input.learningObjective,
    inputDescription: input.inputDescription,
    outputDescription: input.outputDescription,
    constraints: input.constraints,
    starterCode: input.starterCode,
    language: 'python3',
    comparisonPolicy: input.comparisonPolicy,
    status: 'DRAFT' as const,
    cpuTimeLimitSeconds: input.cpuTimeLimitSeconds,
    wallTimeLimitSeconds: input.wallTimeLimitSeconds,
    memoryLimitKb: input.memoryLimitKb,
    testCases: { create: casesData(input.testCases ?? []) },
  };
}

@Injectable()
export class QuestionsService {
  constructor(private readonly prisma: PrismaService) {}
  private async safe<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível acessar o cadastro de questões.', {
        cause: error,
      });
    }
  }

  private async lockQuestion(tx: Prisma.TransactionClient, id: string, authorId: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Question" WHERE "id" = ${id}::uuid AND "authorId" = ${authorId}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundException('Questão não encontrada.');
    return tx.question.findUniqueOrThrow({ where: { id, authorId }, select: questionSelect });
  }

  create(input: CreateQuestionDto, authorId: string) {
    return this.safe(async () =>
      this.prisma.question.create({ data: draftData(input, authorId), select: questionSelect }),
    );
  }

  /** Creates and publishes version 1 inside the caller's transaction, under the same rules as create + publish. */
  async createPublishedIn(
    tx: Prisma.TransactionClient,
    input: CreateQuestionDto,
    authorId: string,
    starterKey: string,
  ) {
    const { id } = await tx.question.create({
      data: { ...draftData(input, authorId), starterKey },
      select: { id: true },
    });
    return this.publishIn(tx, id, authorId);
  }

  list(query: ListQuestionsDto, authorId: string) {
    return this.safe(async () => {
      const where: Prisma.QuestionWhereInput = {
        authorId,
        status: query.status,
        ...(query.search ? { title: { contains: query.search, mode: 'insensitive' } } : {}),
      };
      const [rows, total] = await this.prisma.$transaction(
        [
          this.prisma.question.findMany({
            where,
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: {
              id: true,
              title: true,
              language: true,
              comparisonPolicy: true,
              status: true,
              createdAt: true,
              updatedAt: true,
              publishedAt: true,
              latestVersionNumber: true,
              _count: { select: { testCases: true } },
            },
          }),
          this.prisma.question.count({ where }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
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
        const question = await this.lockQuestion(tx, id, authorId);
        if (question.status !== 'DRAFT')
          throw new ConflictException(
            'Uma questão publicada não pode ser alterada. Abra um novo rascunho.',
          );
        if (
          question.testCases.some((item) => item.visibility === 'HIDDEN') &&
          input.testCases?.some((item) => item.visibility === undefined)
        ) {
          throw new ConflictException(
            'Informe a visibilidade de todos os casos ao substituir uma bateria com casos ocultos.',
          );
        }
        validateLimits(
          input.cpuTimeLimitSeconds ?? question.cpuTimeLimitSeconds,
          input.wallTimeLimitSeconds ?? question.wallTimeLimitSeconds,
        );
        await tx.question.update({
          where: { id, authorId },
          data: {
            title: input.title,
            statement: input.statement,
            learningObjective: input.learningObjective,
            inputDescription: input.inputDescription,
            outputDescription: input.outputDescription,
            constraints: input.constraints,
            starterCode: input.starterCode,
            cpuTimeLimitSeconds: input.cpuTimeLimitSeconds,
            comparisonPolicy: input.comparisonPolicy,
            wallTimeLimitSeconds: input.wallTimeLimitSeconds,
            memoryLimitKb: input.memoryLimitKb,
          },
        });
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
    return this.safe(() => this.prisma.$transaction((tx) => this.publishIn(tx, id, authorId)));
  }

  private async publishIn(tx: Prisma.TransactionClient, id: string, authorId: string) {
    const question = await this.lockQuestion(tx, id, authorId);
    if (question.status === 'PUBLISHED') return question; // Retry never creates another version.
    if (!question.testCases.some((item) => item.visibility === 'PUBLIC'))
      throw new ConflictException('Adicione ao menos um caso público antes de publicar.');
    if (
      question.testCases.length > 20 ||
      new Set(question.testCases.map((item) => item.stdin)).size !== question.testCases.length
    ) {
      throw new ConflictException('A bateria deve ter até 20 casos com entradas distintas.');
    }
    if (question.latestVersionNumber === 2147483647)
      throw new ConflictException('Limite de versões atingido.');
    const number = question.latestVersionNumber + 1;
    const publishedAt = new Date();
    await tx.questionVersion.create({
      data: {
        ...publishedContent(question),
        questionId: id,
        number,
        publishedAt,
        testCases: {
          create: question.testCases.map((item) => ({
            position: item.position,
            stdin: item.stdin,
            expectedOutput: item.expectedOutput,
            explanation: item.explanation,
            visibility: item.visibility,
          })),
        },
      },
    });
    return tx.question.update({
      where: { id, authorId },
      data: { status: 'PUBLISHED', publishedAt, latestVersionNumber: number },
      select: questionSelect,
    });
  }

  openDraft(id: string, authorId: string) {
    return this.safe(() =>
      this.prisma.$transaction(async (tx) => {
        const question = await this.lockQuestion(tx, id, authorId);
        if (question.status === 'DRAFT') return question; // Preserve edits, including on repeated requests.
        return tx.question.update({
          where: { id, authorId },
          data: { status: 'DRAFT', publishedAt: null },
          select: questionSelect,
        });
      }),
    );
  }

  listVersions(id: string, query: QuestionPaginationDto, authorId: string) {
    return this.safe(() =>
      this.prisma.$transaction(
        async (tx) => {
          if (!(await tx.question.findUnique({ where: { id, authorId }, select: { id: true } })))
            throw new NotFoundException('Questão não encontrada.');
          const where = { questionId: id, question: { authorId } };
          const items = await tx.questionVersion.findMany({
            where,
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
            orderBy: { number: 'desc' },
            select: {
              id: true,
              questionId: true,
              number: true,
              title: true,
              language: true,
              comparisonPolicy: true,
              cpuTimeLimitSeconds: true,
              wallTimeLimitSeconds: true,
              memoryLimitKb: true,
              publishedAt: true,
              _count: { select: { testCases: true } },
            },
          });
          const total = await tx.questionVersion.count({ where });
          return {
            items: items.map(({ _count, ...item }) => ({
              ...item,
              testCaseCount: _count.testCases,
            })),
            total,
            page: query.page,
            pageSize: query.pageSize,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      ),
    );
  }

  getVersion(id: string, number: number, authorId: string) {
    return this.safe(async () => {
      const version = await this.prisma.questionVersion.findFirst({
        where: { questionId: id, number, question: { authorId } },
        select: versionSelect,
      });
      if (!version) throw new NotFoundException('Versão não encontrada.');
      return version;
    });
  }

  previewVersion(id: string, number: number, authorId: string) {
    return this.safe(async () => {
      const version = await this.prisma.questionVersion.findFirst({
        where: { questionId: id, number, question: { authorId } },
        select: studentVersionSelect,
      });
      if (!version) throw new NotFoundException('Versão não encontrada.');
      return studentQuestionVersion(version);
    });
  }

  remove(id: string, authorId: string) {
    return this.safe(async () => {
      const deleted = await this.prisma.question.deleteMany({
        where: { id, authorId, status: 'DRAFT', latestVersionNumber: 0 },
      });
      if (!deleted.count) {
        if (
          !(await this.prisma.question.findUnique({
            where: { id, authorId },
            select: { id: true },
          }))
        )
          throw new NotFoundException('Questão não encontrada.');
        throw new ConflictException('Uma questão com versões publicadas não pode ser excluída.');
      }
    });
  }
}
