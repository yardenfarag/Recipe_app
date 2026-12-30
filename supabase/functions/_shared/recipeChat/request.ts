/**
 * What recipe-chat accepts (PIN-245, ADR 046). One function, five actions:
 *
 *   open    the panel opened: suggested questions and how many questions are left today
 *   ask     one question, with or without a photo; the answer is a stream of events (events.ts)
 *   vote    thumbs up or down on one answer
 *   report  "Report this answer": the one question and answer, sent with the cook's say-so
 *   speak   one answer read aloud in Pinchat's voice; the reply is sound (speak.ts)
 *
 * Everything from the app is checked here and nothing else is read from the body. The app names a recipe; it never
 * sends the recipe's text (recipe.ts loads it and checks the cook may open it).
 *
 * Every action may carry `app: 'web'`: the web app says so, for the launch switch (access.ts). Anything else, or
 * nothing, is a phone.
 */
import { HttpError } from '../core/httpError.ts';
import type { ChatApp } from './access.ts';
import { type ChatLanguage, isChatLanguage } from './safetyWords.ts';
import { type ChatPhoto, parseChatPhoto } from './photo.ts';
import { MAX_SPOKEN_CHARS } from './speak.ts';

export const MAX_QUESTION_CHARS = 500;
/** Earlier questions and answers sent along as context. */
export const MAX_HISTORY_TURNS = 10;
const MAX_HISTORY_ANSWER_CHARS = 1_500;
const MAX_REPORT_ANSWER_CHARS = 4_000;
export const MAX_REPORT_NOTE_CHARS = 300;
/** One photo (photo.ts) and a few short fields. */
export const MAX_CHAT_BODY_BYTES = 1_600_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{1,119}$/;
const SHARE_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
const TICKET = /^[A-Za-z0-9_-]{16,40}\.[A-Za-z0-9_-]{40,600}$/;

/** Where the recipe is. The cook's right to open it is checked when it is loaded. */
export type RecipeRef =
  | { kind: 'library'; id: string }
  /** A Hub card, by id or by the name in its link. */
  | { kind: 'hub'; id: string }
  | { kind: 'share'; token: string };

export type ChatTurn = { question: string; answer: string };

type OnRecipe = {
  recipe: RecipeRef;
  /** The app's language. */
  language: ChatLanguage;
  /** The language the cook reads the recipe in, when the app shows a translation. */
  view: ChatLanguage | null;
};

export type OpenRequest = OnRecipe & { action: 'open' };

export type AskRequest = OnRecipe & {
  action: 'ask';
  question: string;
  photo: ChatPhoto | null;
  /** The servings the cook set on the page. Null: as written. */
  servings: number | null;
  /** The step cook mode is on, counted from 1. Null outside cook mode. */
  step: number | null;
  history: ChatTurn[];
};

export type VoteRequest = { action: 'vote'; ticket: string; vote: 'up' | 'down' };

export type ReportRequest = {
  action: 'report';
  ticket: string;
  recipe: RecipeRef;
  question: string;
  answer: string;
  note: string;
  /** Only when the cook ticked "Include my photo". */
  photo: ChatPhoto | null;
};

/** The answer to read, with the ticket that proves Pinchat wrote it. `language` picks the voice. */
export type SpeakRequest = { action: 'speak'; ticket: string; answer: string; language: ChatLanguage };

export type ChatAction = OpenRequest | AskRequest | VoteRequest | ReportRequest | SpeakRequest;

/** One action, and the app it was sent from. */
export type ChatRequest = ChatAction & { app: ChatApp };

const invalid = (message: string) => new HttpError(400, 'invalid_request', message);

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('Invalid request.');
  return value as Record<string, unknown>;
}

/**
 * A line of typed text: no control characters (bidi overrides and zero-width ones included, which can hide text from
 * a reader but not from a model), white space as single spaces, at most `max` characters.
 */
export function cleanLine(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const line = value.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...line].slice(0, max).join('').trim();
}

/** Like `cleanLine`, but line breaks stay (an answer has paragraphs and lists). */
function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const text = value
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/(?!\n)[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029]+/gu, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return [...text].slice(0, max).join('').trim();
}

function parseRecipeRef(raw: unknown): RecipeRef {
  const ref = record(raw);
  if (ref.kind === 'library' && typeof ref.id === 'string' && UUID.test(ref.id)) return { kind: 'library', id: ref.id.toLowerCase() };
  if (ref.kind === 'hub' && typeof ref.id === 'string' && (UUID.test(ref.id) || SLUG.test(ref.id))) {
    return { kind: 'hub', id: ref.id.toLowerCase() };
  }
  if (ref.kind === 'share' && typeof ref.token === 'string' && SHARE_TOKEN.test(ref.token)) return { kind: 'share', token: ref.token };
  throw invalid('Unknown recipe.');
}

function parseOnRecipe(body: Record<string, unknown>): OnRecipe {
  return {
    recipe: parseRecipeRef(body.recipe),
    language: isChatLanguage(body.language) ? body.language : 'en',
    view: isChatLanguage(body.view) ? body.view : null,
  };
}

function wholeNumber(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function parseHistory(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: ChatTurn[] = [];
  // The latest ones: the cook's last question is about them.
  for (const item of raw.slice(-MAX_HISTORY_TURNS)) {
    if (!item || typeof item !== 'object') continue;
    const turn = item as Record<string, unknown>;
    const question = cleanLine(turn.question, MAX_QUESTION_CHARS);
    const answer = cleanText(turn.answer, MAX_HISTORY_ANSWER_CHARS);
    if (question && answer) turns.push({ question, answer });
  }
  return turns;
}

function parseTicket(raw: unknown): string {
  if (typeof raw !== 'string' || !TICKET.test(raw)) throw invalid('Unknown answer.');
  return raw;
}

export function parseChatRequest(raw: unknown): ChatRequest {
  const body = record(raw);
  return { ...parseAction(body), app: body.app === 'web' ? 'web' : 'phone' };
}

function parseAction(body: Record<string, unknown>): ChatAction {
  switch (body.action) {
    case 'open':
      return { action: 'open', ...parseOnRecipe(body) };
    case 'ask': {
      if (typeof body.question !== 'string') throw invalid('Type a question.');
      // Refused, not cut: half a question gets an answer to something the cook didn't ask.
      if ([...body.question.trim()].length > MAX_QUESTION_CHARS * 2) {
        throw new HttpError(400, 'question_too_long', 'That question is too long.');
      }
      const question = cleanLine(body.question, MAX_QUESTION_CHARS + 1);
      if ([...question].length > MAX_QUESTION_CHARS) throw new HttpError(400, 'question_too_long', 'That question is too long.');
      const photo = body.photo == null ? null : parseChatPhoto(body.photo);
      if (!question && !photo) throw invalid('Type a question.');
      return {
        action: 'ask',
        ...parseOnRecipe(body),
        question,
        photo,
        servings: wholeNumber(body.servings, 1, 200),
        step: wholeNumber(body.step, 1, 200),
        history: parseHistory(body.history),
      };
    }
    case 'vote': {
      if (body.vote !== 'up' && body.vote !== 'down') throw invalid('Unknown vote.');
      return { action: 'vote', ticket: parseTicket(body.ticket), vote: body.vote };
    }
    case 'report': {
      const question = cleanLine(body.question, MAX_QUESTION_CHARS);
      const answer = cleanText(body.answer, MAX_REPORT_ANSWER_CHARS);
      if (!answer) throw invalid('Nothing to report.');
      return {
        action: 'report',
        ticket: parseTicket(body.ticket),
        recipe: parseRecipeRef(body.recipe),
        question,
        answer,
        note: cleanText(body.note, MAX_REPORT_NOTE_CHARS),
        photo: body.photo == null ? null : parseChatPhoto(body.photo),
      };
    }
    case 'speak': {
      const answer = cleanText(body.answer, MAX_SPOKEN_CHARS + 1);
      if (!answer) throw invalid('Nothing to read.');
      // Refused, not cut: the app reads a long answer with the device's voice.
      if ([...answer].length > MAX_SPOKEN_CHARS) throw new HttpError(400, 'too_long', 'That answer is too long to read.');
      return { action: 'speak', ticket: parseTicket(body.ticket), answer, language: isChatLanguage(body.language) ? body.language : 'en' };
    }
    default:
      throw invalid('Unknown action.');
  }
}
