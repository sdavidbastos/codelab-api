import { Controller, Get, Header } from '@nestjs/common';
import { openApiDocument } from './openapi.js';

@Controller()
export class ContractsController {
  @Get('openapi.json')
  @Header('Cache-Control','no-store')
  get() { return openApiDocument; }
}
