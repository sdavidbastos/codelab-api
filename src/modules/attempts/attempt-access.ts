import type { Prisma } from '../../generated/prisma/client.js';
import type { SessionUser } from '../auth/auth-http.js';

export function attemptScope(user: SessionUser): Prisma.AttemptWhereInput {
  return user.role === 'TEACHER'
    ? { activity: { classroom: { teacherId: user.id } } }
    : {
        studentId: user.id,
        enrollment: { revokedAt: null },
        activity: { status: { in: ['OPEN', 'CLOSED'] } },
      };
}
