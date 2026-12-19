import { HttpError } from '../core/httpError.ts';
import {
  type ClarificationReply,
  cleanClarifyingText,
  sanitizeClarificationReply,
} from '../extraction/clarifyingQuestions.ts';
import { MAX_ASK_CHARS } from './askRead.ts';

/**
 * ask-recipe's request: `{ ask, request_id, language?, clarification?: { answers, skipped } }` (PIN-65, ADR 045).
 * The second call sends the same ask and request id with the answers; the server reads the ask again and never takes a
 * brief from the app.
 */
export type AskRequest = {
  ask: string;
  requestId: string;
  language: string;
  /** Null on the first call. Present (answered or skipped) means the questions are done. */
  clarification: ClarificationReply | null;
};

const APP_LANGUAGES = new Set(['en', 'he', 'es', 'ru', 'ar']);
const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** A link alone: the app sends it to the link import before calling, and the server says so if one slips through. */
export function isLinkOnly(ask: string): boolean {
  return /^(https?:\/\/|www\.)\S+$/i.test(ask.trim());
}

export function parseAskRequest(raw: unknown): AskRequest {
  const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const ask = cleanClarifyingText(body.ask, MAX_ASK_CHARS);
  if (!ask) throw new HttpError(400, 'invalid_input', 'ask is required');
  const requestId = typeof body.request_id === 'string' ? body.request_id.trim() : '';
  if (!REQUEST_ID.test(requestId)) throw new HttpError(400, 'invalid_input', 'request_id is required');
  const language = typeof body.language === 'string' ? body.language.trim().toLowerCase().slice(0, 2) : 'en';
  return {
    ask,
    requestId,
    language: APP_LANGUAGES.has(language) ? language : 'en',
    clarification: sanitizeClarificationReply(body.clarification),
  };
}

/** Who may ask today. `admins` until Yarden turns it on for everyone (ASK_PINCH_ACCESS). */
export type AskAccess = 'off' | 'admins' | 'everyone';

export function askAccess(value: string | undefined): AskAccess {
  const v = value?.trim().toLowerCase();
  return v === 'everyone' || v === 'off' ? v : 'admins';
}
