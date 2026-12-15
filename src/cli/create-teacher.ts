import 'reflect-metadata';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { AppModule } from '../app.module.js';
import { CreateUserDto } from '../modules/users/create-user.dto.js';
import { UsersService } from '../modules/users/users.service.js';
import { createInputValidationPipe } from '../setup-http.js';

async function readInput(): Promise<unknown> {
  if (!stdin.isTTY || !stdout.isTTY) {
    stdin.setEncoding('utf8');
    let input = '';
    for await (const chunk of stdin) {
      input += String(chunk);
      if (Buffer.byteLength(input) > 8192) throw new BadRequestException();
    }
    try {
      return JSON.parse(input) as unknown;
    } catch {
      throw new BadRequestException();
    }
  }

  let muted = false;
  const output = new Writable({
    write(chunk: Buffer, _encoding, done) {
      if (!muted) stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: stdin, output, terminal: true });
  const abort = new AbortController();
  rl.on('SIGINT', () => abort.abort());
  async function secret(prompt: string): Promise<string> {
    const answer = rl.question(prompt, { signal: abort.signal });
    muted = true;
    try {
      return await answer;
    } finally {
      muted = false;
      stdout.write('\n');
    }
  }
  try {
    const name = await rl.question('Nome: ', { signal: abort.signal });
    const email = await rl.question('E-mail: ', { signal: abort.signal });
    const password = await secret('Senha (12 a 128 caracteres): ');
    if (password !== (await secret('Confirme a senha: '))) throw new BadRequestException();
    return { name, email, password };
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  if (process.argv.length !== 2) throw new BadRequestException();
  const input: unknown = await readInput();
  const dto = (await createInputValidationPipe().transform(input, {
    type: 'body',
    metatype: CreateUserDto,
  })) as CreateUserDto;
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const user = await app.get(UsersService).createTeacher(dto);
    stdout.write(`${JSON.stringify(user)}\n`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const message =
    error instanceof ConflictException
      ? 'E-mail já cadastrado. Nenhuma conta foi alterada.'
      : error instanceof BadRequestException
        ? 'Dados inválidos. Verifique nome, e-mail e senha (12 a 128 caracteres).'
        : 'Não foi possível criar o professor.';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
