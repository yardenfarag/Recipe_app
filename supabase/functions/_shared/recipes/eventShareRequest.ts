import { HttpError } from '../core/httpError.ts';

/** What the database makes (events.sql): 18 random bytes, base64url. */
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export interface EventShareRequest {
  token: string;
}

/** A token that can't be one is a link that doesn't work, the same as one that is gone. */
export function parseEventShareRequest(body: unknown): EventShareRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'invalid_request', 'Invalid request');
  }
  const { token } = body as { token?: unknown };
  if (typeof token !== 'string' || !TOKEN.test(token.trim())) throw menuNotFound();
  return { token: token.trim() };
}

export const menuNotFound = () => new HttpError(404, 'menu_not_found', 'This menu isn’t shared any more');
