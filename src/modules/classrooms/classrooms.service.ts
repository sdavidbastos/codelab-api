import {
  BadRequestException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { SessionUser } from '../auth/auth-http.js';
import { CreateClassroomDto, ListClassroomsDto, UpdateClassroomDto } from './classroom.dto.js';
import { classroomScope } from './classroom-access.js';

const classroomSelect = {
  id: true,
  name: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  teacher: { select: { id: true, name: true } },
} satisfies Prisma.ClassroomSelect;

@Injectable()
export class ClassroomsService {
  constructor(private readonly prisma: PrismaService) {}

  private async safe<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível acessar as turmas.', {
        cause: error,
      });
    }
  }

  create(input: CreateClassroomDto, teacherId: string) {
    return this.safe(() =>
      this.prisma.classroom.create({
        data: { name: input.name, description: input.description, teacherId },
        select: classroomSelect,
      }),
    );
  }

  list(query: ListClassroomsDto, user: SessionUser) {
    return this.safe(async () => {
      const where: Prisma.ClassroomWhereInput = {
        ...classroomScope(user),
        ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
      };
      const [items, total] = await this.prisma.$transaction(
        [
          this.prisma.classroom.findMany({
            where,
            select: classroomSelect,
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          }),
          this.prisma.classroom.count({ where }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
      return { items, total, page: query.page, pageSize: query.pageSize };
    });
  }

  get(id: string, user: SessionUser) {
    return this.safe(async () => {
      const classroom = await this.prisma.classroom.findFirst({
        where: { id, ...classroomScope(user) },
        select: classroomSelect,
      });
      if (!classroom) throw new NotFoundException('Turma não encontrada.');
      return classroom;
    });
  }

  update(id: string, input: UpdateClassroomDto, teacherId: string) {
    return this.safe(async () => {
      if (input.name === undefined && input.description === undefined)
        throw new BadRequestException('Informe ao menos um campo para atualizar.');
      try {
        return await this.prisma.classroom.update({
          where: { id, teacherId },
          data: { name: input.name, description: input.description },
          select: classroomSelect,
        });
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025')
          throw new NotFoundException('Turma não encontrada.');
        throw error;
      }
    });
  }
}
