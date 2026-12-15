import { IsString, IsUUID, ValidateBy } from 'class-validator';

// Match the B10 transport's UTF-16 length and lossless UTF-8 requirements.
export function validAttemptSource(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 20000 &&
    /\S/u.test(value) &&
    !value.includes('\u0000') &&
    Buffer.from(value, 'utf8').toString('utf8') === value
  );
}

export class CreateAttemptDto {
  @IsUUID()
  requestId!: string;

  @IsString()
  @ValidateBy({
    name: 'validAttemptSource',
    validator: {
      validate: validAttemptSource,
      defaultMessage: () => 'sourceCode contém texto inválido ou excede o limite permitido.',
    },
  })
  sourceCode!: string;
}

// Dispatch takes its immutable source/version from the accepted attempt.
export class AttemptActionDto {}
