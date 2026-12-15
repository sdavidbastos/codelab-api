import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { SessionUser } from '../auth/auth-http.js';

export function classroomScope(user: SessionUser): Prisma.ClassroomWhereInput {
  return user.role === 'TEACHER'
    ? { teacherId: user.id }
    : { enrollments: { some: { studentId: user.id, revokedAt: null } } };
}

// Serialize enrollment lifecycle changes on the parent, with ownership checked
// inside the same transaction. No timestamp changes merely to acquire a lock.
export async function lockOwnedClassroom(
  tx: Prisma.TransactionClient,
  id: string,
  teacherId: string,
): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Classroom"
    WHERE "id" = ${id}::uuid AND "teacherId" = ${teacherId}::uuid FOR UPDATE`;
  if (!rows.length) throw new NotFoundException('Turma não encontrada.');
}
