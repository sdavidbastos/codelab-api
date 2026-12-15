import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { RateLimitService } from './rate-limit.service.js';

@Module({ imports: [DatabaseModule], providers: [RateLimitService], exports: [RateLimitService] })
export class RateLimitModule {}
