import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { HealthService } from './health.service.js';
import type { LivenessResponse } from './health.service.js';

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthService,
    private readonly database: PrismaService,
  ) {}

  @Get()
  getLiveness(): LivenessResponse {
    return this.health.getLiveness();
  }

  @Get('ready')
  async getReadiness(): Promise<{ status: 'ok'; database: 'up' }> {
    if (!(await this.database.isReady())) {
      throw new ServiceUnavailableException({ status: 'unavailable', database: 'down' });
    }
    return { status: 'ok', database: 'up' };
  }
}
