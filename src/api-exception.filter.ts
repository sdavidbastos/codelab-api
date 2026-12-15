import {
  ArgumentsHost,
  Catch,
  HttpException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

interface RequestLike {
  method?: string;
  route?: { path?: unknown };
}
interface ResponseLike {
  setHeader(name: string, value: string): void;
}
type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields | undefined =>
  typeof value === 'object' && value !== null ? (value as Fields) : undefined;

// Class and code only. Messages are never logged: database drivers may quote
// stored values, and executor errors may echo source code or test input.
export function errorName(error: unknown): string {
  const name = error instanceof Error ? error.constructor.name || error.name : typeof error;
  return /^[A-Za-z0-9_]{1,60}$/.test(name) ? name : 'Unknown';
}
export function errorCode(error: unknown): string | undefined {
  for (
    let current = fields(error), depth = 0;
    current && depth < 3;
    current = fields(current.cause), depth++
  ) {
    if (typeof current.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(current.code))
      return current.code;
  }
  return undefined;
}
function statusOf(exception: unknown): number {
  if (exception instanceof HttpException) return exception.getStatus();
  const status = fields(exception)?.statusCode ?? fields(exception)?.status;
  return typeof status === 'number' && status >= 400 && status <= 599 ? status : 500;
}

// One structured line per server failure (5xx) or quota rejection (429),
// with the route pattern rather than the URL (no identifiers or query).
@Catch()
export class ApiExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger('HTTP');

  override catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<RequestLike>();
    const status = statusOf(exception);
    if (status >= 500 || status === 429) {
      const cause =
        exception instanceof HttpException && exception.cause !== undefined
          ? exception.cause
          : exception;
      const entry = JSON.stringify({
        event: status === 429 ? 'request_limited' : 'request_failed',
        method: request.method,
        route: typeof request.route?.path === 'string' ? request.route.path : 'unmatched',
        status,
        error: errorName(cause),
        code: errorCode(cause),
      });
      if (status === 429) this.logger.warn(entry);
      else this.logger.error(entry);
    }
    if (exception instanceof HttpException) {
      const retry = fields(exception.getResponse())?.retryAfterSeconds;
      if (status === 429 && typeof retry === 'number')
        http.getResponse<ResponseLike>().setHeader('Retry-After', String(retry));
      return super.catch(exception, host);
    }
    // Parser errors (413, malformed JSON) keep their generic client message;
    // anything unexpected becomes an opaque 500 without Nest's stack logging.
    return super.catch(status < 500 ? exception : new InternalServerErrorException(), host);
  }
}
