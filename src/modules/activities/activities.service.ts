import {
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { SessionUser } from '../auth/auth-http.js';
import { classroomScope, lockOwnedClassroom } from '../classrooms/classroom-access.js';
import { studentQuestionVersion } from '../questions/question-projections.js';
import { studentVersionSelect } from '../questions/question-selects.js';
import { CreateActivityDto, ListActivitiesDto } from './activity.dto.js';

const summarySelect = {
  id: true,
  title: true,
  description: true,
  status: true,
  openedAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  classroom: { select: { id: true, name: true } },
  questionVersion: {
    select: {
      id: true,
      questionId: true,
      number: true,
      title: true,
      language: true,
      comparisonPolicy: true,
      publishedAt: true,
    },
  },
} satisfies Prisma.ActivitySelect;
const detailSelect = {
  ...summarySelect,
  questionVersion: { select: studentVersionSelect },
} satisfies Prisma.ActivitySelect;

function activityScope(user: SessionUser): Prisma.ActivityWhereInput {
  return {
    classroom: classroomScope(user),
    ...(user.role === 'STUDENT' ? { status: { in: ['OPEN', 'CLOSED'] } } : {}),
  };
}

@Injectable()
export class ActivitiesService {
  constructor(private readonly prisma: PrismaService) {}

  private async safe<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível acessar as atividades.', {
        cause: error,
      });
    }
  }

  create(classroomId: string, input: CreateActivityDto, teacherId: string) {
    return this.safe(() =>
      this.prisma.$transaction(async (tx) => {
        await lockOwnedClassroom(tx, classroomId, teacherId);
        const version = await tx.questionVersion.findFirst({
          where: { id: input.questionVersionId, question: { authorId: teacherId } },
          select: { id: true },
        });
        if (!version) throw new NotFoundException('Versão publicada não encontrada.');
        return tx.activity.create({
          data: {
            classroomId,
            questionVersionId: version.id,
            title: input.title,
            description: input.description,
            status: 'DRAFT',
          },
          select: summarySelect,
        });
      }),
    );
  }

  list(classroomId: string, query: ListActivitiesDto, user: SessionUser) {
    return this.safe(() =>
      this.prisma.$transaction(
        async (tx) => {
          if (
            !(await tx.classroom.findFirst({
              where: { id: classroomId, ...classroomScope(user) },
              select: { id: true },
            }))
          ) {
            throw new NotFoundException('Turma não encontrada.');
          }
          const where: Prisma.ActivityWhereInput = {
            AND: [
              { classroomId },
              activityScope(user),
              ...(query.status ? [{ status: query.status }] : []),
              ...(query.search
                ? [{ title: { contains: query.search, mode: 'insensitive' as const } }]
                : []),
            ],
          };
          const items = await tx.activity.findMany({
            where,
            select: summarySelect,
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          });
          const total = await tx.activity.count({ where });
          return { items, total, page: query.page, pageSize: query.pageSize };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      ),
    );
  }

  get(id: string, user: SessionUser) {
    return this.safe(async () => {
      const activity = await this.prisma.activity.findFirst({
        where: { id, ...activityScope(user) },
        select: detailSelect,
      });
      if (!activity) throw new NotFoundException('Atividade não encontrada.');
      return { ...activity, questionVersion: studentQuestionVersion(activity.questionVersion) };
    });
  }

  private async lockOwnedActivity(tx: Prisma.TransactionClient, id: string, teacherId: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT a."id" FROM "Activity" a JOIN "Classroom" c ON c."id" = a."classroomId"
      WHERE a."id" = ${id}::uuid AND c."teacherId" = ${teacherId}::uuid FOR UPDATE OF a`;
    if (!rows.length) throw new NotFoundException('Atividade não encontrada.');
    return tx.activity.findUniqueOrThrow({
      where: { id, classroom: { teacherId } },
      select: summarySelect,
    });
  }

  open(id: string, teacherId: string) {
    return this.safe(() =>
      this.prisma.$transaction(async (tx) => {
        const activity = await this.lockOwnedActivity(tx, id, teacherId);
        if (activity.status === 'OPEN') return activity;
        if (activity.status === 'CLOSED')
          throw new ConflictException('Uma atividade encerrada não pode ser reaberta.');
        return tx.activity.update({
          where: { id },
          data: { status: 'OPEN', openedAt: new Date() },
          select: summarySelect,
        });
      }),
    );
  }

  close(id: string, teacherId: string) {
    return this.safe(() =>
      this.prisma.$transaction(async (tx) => {
        const activity = await this.lockOwnedActivity(tx, id, teacherId);
        if (activity.status === 'CLOSED') return activity;
        if (activity.status === 'DRAFT')
          throw new ConflictException('Abra a atividade antes de encerrá-la.');
        const closedAt = new Date(Math.max(Date.now(), activity.openedAt?.getTime() ?? 0));
        return tx.activity.update({
          where: { id },
          data: { status: 'CLOSED', closedAt },
          select: summarySelect,
        });
      }),
    );
  }
}
