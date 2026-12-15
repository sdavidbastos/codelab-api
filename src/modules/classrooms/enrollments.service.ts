import {
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { ClassroomPaginationDto, CreateEnrollmentDto } from './classroom.dto.js';
import { lockOwnedClassroom } from './classroom-access.js';

const enrollmentSelect = {
  id: true,
  createdAt: true,
  updatedAt: true,
  student: { select: { id: true, name: true, email: true } },
} satisfies Prisma.EnrollmentSelect;

@Injectable()
export class EnrollmentsService {
  constructor(private readonly prisma: PrismaService) {}

  private async safe<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Não foi possível acessar as matrículas.', {
        cause: error,
      });
    }
  }

  enroll(classroomId: string, input: CreateEnrollmentDto, teacherId: string) {
    return this.safe(() =>
      this.prisma.$transaction(async (tx) => {
        await lockOwnedClassroom(tx, classroomId, teacherId);
        const student = await tx.user.findUnique({
          where: { email: input.email },
          select: { id: true, role: true },
        });
        if (!student || student.role !== 'STUDENT')
          throw new NotFoundException('Aluno não encontrado.');
        const where = { classroomId_studentId: { classroomId, studentId: student.id } };
        const existing = await tx.enrollment.findUnique({
          where,
          select: { id: true, revokedAt: true },
        });
        if (existing && !existing.revokedAt)
          throw new ConflictException('Aluno já matriculado nesta turma.');
        if (existing)
          return tx.enrollment.update({
            where,
            data: { revokedAt: null },
            select: enrollmentSelect,
          });
        return tx.enrollment.create({
          data: { classroomId, studentId: student.id },
          select: enrollmentSelect,
        });
      }),
    );
  }

  list(classroomId: string, query: ClassroomPaginationDto, teacherId: string) {
    return this.safe(() =>
      this.prisma.$transaction(
        async (tx) => {
          const owned = await tx.classroom.findUnique({
            where: { id: classroomId, teacherId },
            select: { id: true },
          });
          if (!owned) throw new NotFoundException('Turma não encontrada.');
          const where = { classroomId, revokedAt: null, classroom: { teacherId } };
          const items = await tx.enrollment.findMany({
            where,
            select: enrollmentSelect,
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          });
          const total = await tx.enrollment.count({ where });
          return { items, total, page: query.page, pageSize: query.pageSize };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      ),
    );
  }

  revoke(classroomId: string, studentId: string, teacherId: string) {
    return this.safe(() =>
      this.prisma.$transaction(async (tx) => {
        await lockOwnedClassroom(tx, classroomId, teacherId);
        const where = { classroomId_studentId: { classroomId, studentId } };
        const existing = await tx.enrollment.findUnique({ where, select: { revokedAt: true } });
        if (!existing) throw new NotFoundException('Matrícula não encontrada.');
        if (!existing.revokedAt)
          await tx.enrollment.update({ where, data: { revokedAt: new Date() } });
      }),
    );
  }
}
