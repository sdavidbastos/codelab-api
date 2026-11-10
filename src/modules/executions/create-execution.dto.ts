import { IsIn, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';

export class CreateExecutionDto {
  @IsString()
  @Length(1, 20000)
  @Matches(/\S/u)
  sourceCode!: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn(['python3'])
  language?: 'python3';

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(10000)
  stdin?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(10000)
  expectedOutput?: string;
}
