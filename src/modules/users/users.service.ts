import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, UserRole } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { CreateUserDto } from './create-user.dto.js';
import { PasswordService } from './password.service.js';

const publicUserSelect = {
  id: true, name: true, email: true, role: true, createdAt: true,
} satisfies Prisma.UserSelect;

export type UserResponse = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService, private readonly passwords: PasswordService) {}

  registerStudent(input: CreateUserDto): Promise<UserResponse> {
    return this.create(input, UserRole.STUDENT);
  }

  // Called exclusively by the administrative CLI, never by an HTTP route.
  createTeacher(input: CreateUserDto): Promise<UserResponse> {
    return this.create(input, UserRole.TEACHER);
  }

  private async create(input: CreateUserDto, role: UserRole): Promise<UserResponse> {
    const passwordHash = await this.passwords.hash(input.password);
    try {
      return await this.prisma.user.create({
        data: { name: input.name, email: input.email, passwordHash, role },
        select: publicUserSelect,
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('E-mail já cadastrado.');
      }
      // Do not let Nest log raw database exceptions or password hashes.
      throw new ServiceUnavailableException('Não foi possível cadastrar o usuário.');
    }
  }
}
