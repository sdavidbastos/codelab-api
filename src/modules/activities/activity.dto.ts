import { Transform } from 'class-transformer';
import { IsEnum, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { ActivityStatus } from '../../generated/prisma/client.js';
import { ClassroomPaginationDto } from '../classrooms/classroom.dto.js';

export class CreateActivityDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 160)
  @Matches(/^[^\u0000-\u001f\u007f]+$/u)
  title!: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsUUID()
  questionVersionId!: string;
}

export class ListActivitiesDto extends ClassroomPaginationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsEnum(ActivityStatus)
  status?: ActivityStatus;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  search?: string;
}

// Lifecycle actions accept no client-controlled state, dates or actor fields.
export class ActivityActionDto {}
