import { HttpException } from '@nestjs/common';

// Every 429 states when retrying makes sense; the global filter mirrors it in
// the Retry-After header. Seconds are rounded up so waiting them is enough.
export class TooManyRequestsException extends HttpException {
  constructor(message: string, retryAfterMs: number) {
    super(
      {
        statusCode: 429,
        message,
        error: 'Too Many Requests',
        retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      },
      429,
    );
  }
}
