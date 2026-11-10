import { Injectable } from '@nestjs/common';

export interface LivenessResponse {
  status: 'ok';
  service: 'codelab-api';
}

@Injectable()
export class HealthService {
  getLiveness(): LivenessResponse {
    return { status: 'ok', service: 'codelab-api' };
  }
}
