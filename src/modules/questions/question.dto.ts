import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  OutputComparisonPolicy,
  QuestionStatus,
  TestCaseVisibility,
} from '../../generated/prisma/client.js';

export class QuestionTestCaseDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsEnum(TestCaseVisibility)
  visibility?: TestCaseVisibility;

  @IsString()
  @MaxLength(10000)
  stdin!: string;

  @IsString()
  @MaxLength(10000)
  expectedOutput!: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(2000)
  explanation?: string;
}

class QuestionFieldsDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsEnum(OutputComparisonPolicy)
  comparisonPolicy?: OutputComparisonPolicy;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(2)
  cpuTimeLimitSeconds?: number;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(5)
  wallTimeLimitSeconds?: number;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(16384)
  @Max(128000)
  memoryLimitKb?: number;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(2000)
  learningObjective?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(5000)
  inputDescription?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(5000)
  outputDescription?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(5000)
  constraints?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(20000)
  starterCode?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn(['python3'])
  language?: 'python3';

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => QuestionTestCaseDto)
  testCases?: QuestionTestCaseDto[];
}

export class CreateQuestionDto extends QuestionFieldsDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 160)
  @Matches(/^[^\u0000-\u001f\u007f]+$/u)
  title!: string;

  @IsString()
  @Length(10, 20000)
  @Matches(/\S/u)
  statement!: string;
}

export class UpdateQuestionDto extends QuestionFieldsDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 160)
  @Matches(/^[^\u0000-\u001f\u007f]+$/u)
  title?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @Length(10, 20000)
  @Matches(/\S/u)
  statement?: string;
}

export class QuestionPaginationDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize = 20;
}

export class ListQuestionsDto extends QuestionPaginationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsEnum(QuestionStatus)
  status?: QuestionStatus;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  search?: string;
}

// Publication has no client-controlled fields.
export class PublishQuestionDto {}

export class QuestionVersionParamsDto {
  @IsUUID()
  id!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(2147483647)
  versionNumber!: number;
}
