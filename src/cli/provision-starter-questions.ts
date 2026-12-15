import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { argv, stderr, stdout } from 'node:process';
import { AppModule } from '../app.module.js';
import { StarterQuestionsService } from '../modules/starter-questions/starter-questions.service.js';

// Gives every teacher the starter exercises they still lack. Idempotent; prints only counts.
async function main() {
  if (argv.length !== 2) throw new Error('This command takes no arguments.');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const { teachers, created } = await app.get(StarterQuestionsService).provisionAllTeachers();
    stdout.write(
      `Exercícios padrão: ${created} criado(s); ${teachers} professor(es) conferido(s).\n`,
    );
  } finally {
    await app.close();
  }
}

void main().catch(() => {
  stderr.write(
    'Não foi possível preparar os exercícios padrão. Nenhum professor ficou com cópia parcial.\n',
  );
  process.exitCode = 1;
});
