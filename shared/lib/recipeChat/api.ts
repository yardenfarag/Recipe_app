/**
 * Calls to the `recipe-chat` function (PIN-245, ADR 046): open a recipe's conversation, ask a question and read the
 * answer as it is written, vote on an answer, report one, and get an answer as sound.
 *
 * The answer is a stream, which supabase-js can't read on a phone, so these calls go straight to the function with
 * the cook's session. Each app passes its own `fetch`: the browser's on the web, `expo/fetch` on the phone.
 */
import { supabase, supabaseEndpoint } from '../supabase/client';
import { type ChatEvent, type ChatLanguage, type ChatLeft, readChatEvent, readChatLeft, type RecipeRef } from './types';

/** The part of a fetch answer these calls use. The browser's and Expo's both fit. */
export type ChatFetchResponse = {
  ok: boolean;
  status: number;
  text(): Promise<string>;
  /** The whole answer as bytes: the sound of a spoken answer. */
  arrayBuffer?(): Promise<ArrayBuffer>;
  body?: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel(reason?: unknown): Promise<unknown> | void } } | null;
};

export type ChatFetch = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<ChatFetchResponse>;

/** Why a call got no answer. `offline`: the request never reached the server. */
export type ChatRefusal =
  | 'auth_required'
  | 'not_enabled'
  | 'recipe_not_found'
  | 'question_too_long'
  | 'invalid_photo'
  | 'daily_limit'
  | 'photo_limit'
  | 'offline'
  | 'failed';

const KNOWN_REFUSALS: readonly ChatRefusal[] = ['auth_required', 'not_enabled', 'recipe_not_found', 'question_too_long', 'invalid_photo', 'daily_limit', 'photo_limit'];

type Failure = { ok: false; code: ChatRefusal; left?: ChatLeft; resetsAt?: string | null };

function parseJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function headers(): Promise<Record<string, string> | null> {
  const endpoint = supabaseEndpoint();
  if (!endpoint) return null;
  const session = await supabase.auth
    .getSession()
    .then(({ data }) => data.session)
    .catch(() => null);
  if (!session?.access_token) return null;
  return { apikey: endpoint.key, authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' };
}

async function failureOf(response: ChatFetchResponse): Promise<Failure> {
  const body = parseJson(await response.text().catch(() => ''));
  const code = KNOWN_REFUSALS.find((known) => known === body?.code) ?? (response.status === 401 ? 'auth_required' : 'failed');
  if (code === 'daily_limit' || code === 'photo_limit') {
    return { ok: false, code, left: readChatLeft(body?.left), resetsAt: typeof body?.resets_at === 'string' ? body.resets_at : null };
  }
  return { ok: false, code };
}

async function post(fetchImpl: ChatFetch, body: Record<string, unknown>, accept: string, signal?: AbortSignal): Promise<ChatFetchResponse | Failure> {
  const endpoint = supabaseEndpoint();
  const base = await headers();
  if (!endpoint || !base) return { ok: false, code: 'auth_required' };
  try {
    return await fetchImpl(`${endpoint.url}/functions/v1/recipe-chat`, { method: 'POST', headers: { ...base, accept }, body: JSON.stringify(body), signal });
  } catch {
    return { ok: false, code: 'offline' };
  }
}

const isFailure = (value: ChatFetchResponse | Failure): value is Failure => value.ok === false && 'code' in value;

/** Whether this cook sees Pinchat at all (the launch switch). A guest gets true only when it is on for everyone. */
export async function fetchChatEnabled(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('recipe_chat_enabled');
    return !error && data === true;
  } catch {
    return false;
  }
}

export type OnRecipe = { recipe: RecipeRef; language: ChatLanguage; view: ChatLanguage | null };

export type OpenChatResult = { ok: true; suggestions: string[]; left: ChatLeft } | Failure;

/** Opening the panel: the questions suggested for this recipe (written on first open) and what is left today. */
export async function openChat(fetchImpl: ChatFetch, on: OnRecipe, signal?: AbortSignal): Promise<OpenChatResult> {
  const response = await post(fetchImpl, { action: 'open', ...on }, 'application/json', signal);
  if (isFailure(response)) return response;
  if (!response.ok) return failureOf(response);
  const body = parseJson(await response.text().catch(() => ''));
  if (!body) return { ok: false, code: 'failed' };
  const suggestions = Array.isArray(body.suggestions)
    ? body.suggestions.filter((item): item is string => typeof item === 'string' && item.trim().length > 0 && item.length <= 120).slice(0, 4)
    : [];
  return { ok: true, suggestions, left: readChatLeft(body.left) };
}

/** Cuts a stream of text into the `data:` messages in it. Lines that start with ":" are keep-alives. */
export function createEventReader(): { push(chunk: string): unknown[] } {
  let buffer = '';
  return {
    push(chunk) {
      buffer += chunk.replace(/\r\n?/g, '\n');
      const out: unknown[] = [];
      for (;;) {
        const end = buffer.indexOf('\n\n');
        if (end === -1) break;
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = block
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
          .join('\n');
        if (!data) continue;
        try {
          out.push(JSON.parse(data));
        } catch {
          // A broken message is skipped; the end of the stream says whether the answer was whole.
        }
      }
      return out;
    },
  };
}

export type AskChatInput = OnRecipe & {
  question: string;
  /** A JPEG as base64, already made small by the app. */
  photo: string | null;
  servings: number | null;
  /** The step cook mode is on, from 1. */
  step: number | null;
  history: { question: string; answer: string }[];
};

export type AskChatEnd =
  /** The stream ran to its end. Whether an answer came is in the events (`done` or `error`), or in neither. */
  | { ok: true }
  | Failure;

/** How a decoder is made. Passed in for tests; both apps have `TextDecoder`. */
type Decode = (bytes: Uint8Array | undefined, last: boolean) => string;

function newDecoder(): Decode {
  const decoder = new TextDecoder();
  return (bytes, last) => (bytes ? decoder.decode(bytes, { stream: !last }) : last ? decoder.decode() : '');
}

/**
 * Asks one question. Events arrive through `onEvent` as the server sends them: sentences, warnings, and at last
 * `done` or `error`. Never throws. Aborting `signal` (the cook pressed Stop or closed the panel) ends it quietly.
 */
export async function askChat(
  fetchImpl: ChatFetch,
  input: AskChatInput,
  options: { signal?: AbortSignal; onEvent(event: ChatEvent): void },
): Promise<AskChatEnd> {
  const response = await post(fetchImpl, { action: 'ask', ...input }, 'text/event-stream', options.signal);
  if (isFailure(response)) return response;
  if (!response.ok) return failureOf(response);

  const events = createEventReader();
  const deliver = (chunk: string) => {
    for (const raw of events.push(chunk)) {
      const event = readChatEvent(raw);
      if (event) options.onEvent(event);
    }
  };

  const reader = response.body?.getReader?.();
  try {
    if (!reader) {
      // No stream to read (an old runtime): the whole answer at once.
      deliver(`${await response.text()}\n\n`);
      return { ok: true };
    }
    const decode = newDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      deliver(decode(value, false));
    }
    deliver(`${decode(undefined, true)}\n\n`);
    return { ok: true };
  } catch {
    // The connection dropped, or the cook stopped it. What arrived is already shown.
    return { ok: false, code: 'offline' };
  }
}

/** A thumb up or down on an answer. Only the vote is saved, with no name on it. */
export async function voteOnAnswer(fetchImpl: ChatFetch, ticket: string, vote: 'up' | 'down'): Promise<boolean> {
  const response = await post(fetchImpl, { action: 'vote', ticket, vote }, 'application/json');
  return !isFailure(response) && response.ok;
}

/**
 * One answer as sound, in Pinchat's own voice (`action: 'speak'`). The server reads only an answer it wrote: the
 * ticket proves it. `limit`: today's readings are used up. `never`: it won't read this one. Null: it failed this time.
 */
export async function fetchAnswerSpeech(
  fetchImpl: ChatFetch,
  input: { ticket: string; answer: string; language: ChatLanguage },
  signal?: AbortSignal,
): Promise<ArrayBuffer | 'limit' | 'never' | null> {
  const response = await post(fetchImpl, { action: 'speak', ...input }, 'audio/mpeg', signal);
  if (isFailure(response)) return null;
  if (response.status === 429) return 'limit';
  if (response.status === 400 || response.status === 404) return 'never';
  if (!response.ok || !response.arrayBuffer) return null;
  try {
    const clip = await response.arrayBuffer();
    return clip.byteLength > 0 ? clip : null;
  } catch {
    // The connection dropped, or the cook stopped it.
    return null;
  }
}

export type ReportInput = { ticket: string; recipe: RecipeRef; question: string; answer: string; note: string; photo: string | null };

/** "Report this answer": sends this question and answer (and the photo, only when the cook ticked it) to the team. */
export async function reportAnswer(fetchImpl: ChatFetch, input: ReportInput): Promise<boolean> {
  const response = await post(fetchImpl, { action: 'report', ...input }, 'application/json');
  return !isFailure(response) && response.ok;
}
