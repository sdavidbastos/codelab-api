import { Type } from 'class-transformer';
import { IsIn, IsInt, IsUUID, Max, Min, ValidateIf } from 'class-validator';
import { ClassroomPaginationDto } from '../classrooms/classroom.dto.js';
import { EVALUATION_CATEGORIES, type EvaluationCategory } from './attempt-consolidation.js';

export class TeacherAttemptsDto extends ClassroomPaginationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  activityId?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  studentId?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  attemptId?: string;
}
export class ActivityProgressDto extends ClassroomPaginationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  studentId?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn([...EVALUATION_CATEGORIES, 'NO_SUBMISSION'])
  category?: EvaluationCategory | 'NO_SUBMISSION';
}
export class RunResultsParamsDto {
  @IsUUID()
  id!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  runNumber!: number;
}

// Result projections cannot be widened by fields/includeHidden query strings.
export class ResultsQueryDto {}
