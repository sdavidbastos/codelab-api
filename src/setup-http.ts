import { INestApplication, ValidationPipe } from '@nestjs/common';

export function createInputValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
  });
}

export function configureHttp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(createInputValidationPipe());
}
