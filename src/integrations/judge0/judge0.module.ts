import { Module } from '@nestjs/common';
import { Judge0Port } from './judge0.port.js';
import { Judge0HttpAdapter } from './judge0-http.adapter.js';

@Module({
  providers: [{ provide: Judge0Port, useClass: Judge0HttpAdapter }],
  exports: [Judge0Port],
})
export class Judge0Module {}
