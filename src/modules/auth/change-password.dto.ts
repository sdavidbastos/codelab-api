import { IsString, Length, Matches } from 'class-validator';

export class ChangePasswordDto {
  // Bounded like the login password; the stored hash decides whether it matches.
  @IsString()
  @Length(1, 128)
  currentPassword!: string;

  // Same rules as registration (CreateUserDto): spaces and Unicode are preserved.
  @IsString()
  @Length(12, 128)
  @Matches(/\S/u, { message: 'newPassword deve conter ao menos um caractere não branco' })
  newPassword!: string;
}
