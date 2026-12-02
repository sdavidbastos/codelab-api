import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AttemptsController } from './attempts.controller.js';
import { AttemptsService } from './attempts.service.js';

@Module({ imports: [DatabaseModule, AuthModule], controllers: [AttemptsController], providers: [AttemptsService] })
export class AttemptsModule {}
