import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { UserRole } from '../../generated/prisma/client.js';

export const SESSION_COOKIE = 'codelab_session';
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}
export interface SessionContext {
  token: string;
  tokenHash: string;
  expiresAt: Date;
  user: SessionUser | null;
}
export interface AuthRequest extends IncomingMessage {
  auth?: SessionContext;
}
export const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex');
export const csrfToken = (token: string) =>
  createHmac('sha256', token).update('codelab:csrf:v1').digest('hex');

export function sessionCookie(request: IncomingMessage): string | undefined {
  const values = (request.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (values.length !== 1) return undefined;
  const value = values[0].slice(SESSION_COOKIE.length + 1);
  return /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}

// Express derives `ip` from the socket plus only the trusted proxy hops
// (configureHttp); without Express, fall back to the socket itself.
export function clientAddress(request: IncomingMessage): string {
  const ip = (request as IncomingMessage & { ip?: unknown }).ip;
  return typeof ip === 'string' && ip ? ip : (request.socket.remoteAddress ?? 'unknown');
}

export function validCsrf(request: IncomingMessage, token: string): boolean {
  const submitted = request.headers['x-csrf-token'];
  return (
    typeof submitted === 'string' &&
    /^[a-f0-9]{64}$/.test(submitted) &&
    timingSafeEqual(Buffer.from(submitted, 'hex'), Buffer.from(csrfToken(token), 'hex'))
  );
}

export function writeSessionCookie(
  response: ServerResponse,
  token: string,
  expiresAt: Date,
  secure: boolean,
): void {
  response.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${token}; Path=/api; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secure ? '; Secure' : ''}`,
  );
}

export function clearSessionCookie(response: ServerResponse, secure: boolean): void {
  response.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`,
  );
}
