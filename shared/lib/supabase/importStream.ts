/**
 * An import's answer as a stream (PIN-200): the stages it goes through, the title and ingredients as soon as they are
 * read, then the same answer an import without a stream gets (supabase/functions/_shared/extraction/importStream.ts).
 *
 * supabase-js can't read a stream on a phone, so this calls the function directly with the cook's session. Each app
 * passes its own `fetch`: the browser's on the web, `expo/fetch` on the phone.
 */
import { createEventReader } from '../eventStream';
import { IMPORT_STAGES, type ImportStage } from '../snapProgress';
import { supabase, supabaseEndpoint } from './client';

/**
 * What the wait can show. `draft`: a whole recipe was read, and only the last checks are left. `translation`: it is
 * written in `from` and is being translated into `to`, the app's language, before the answer (PIN-252).
 */
export type ImportProgress = {
  stage: ImportStage | null;
  draft: { title: string; ingredients: string[] } | null;
  translation?: { from: string; to: string };
};

type StreamResponse = {
  ok: boolean;
  text(): Promise<string>;
  body?: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }> } } | null;
};

export type StreamFetch = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string },
) => Promise<StreamResponse>;

/** How the call ended. `body` null: no answer that can be read, so whether it charged is unknown. */
export type StreamAnswer = { ok: boolean; body: unknown };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The progress after this event, or null when it changes nothing (an unknown event, or a stage already passed). */
export function readImportEvent(raw: unknown, now: ImportProgress): ImportProgress | null {
  if (!isObject(raw)) return null;
  if (raw.type === 'stage') {
    const index = IMPORT_STAGES.indexOf(raw.stage as ImportStage);
    const current = now.stage === null ? -1 : IMPORT_STAGES.indexOf(now.stage);
    return index > current ? { ...now, stage: IMPORT_STAGES[index] } : null;
  }
  if (raw.type === 'draft' && typeof raw.title === 'string' && Array.isArray(raw.ingredients)) {
    const ingredients = raw.ingredients.filter((name): name is string => typeof name === 'string');
    return { ...now, draft: { title: raw.title, ingredients } };
  }
  if (raw.type === 'translation' && typeof raw.from === 'string' && typeof raw.to === 'string') {
    return { ...now, translation: { from: raw.from, to: raw.to } };
  }
  return null;
}

/** Null when there is no session to call with. Never throws. */
export async function sendImportStream(
  fetchImpl: StreamFetch,
  fn: string,
  body: Record<string, unknown>,
  onEvent: (raw: unknown) => void,
): Promise<StreamAnswer | null> {
  const endpoint = supabaseEndpoint();
  const session = endpoint
    ? await supabase.auth
        .getSession()
        .then(({ data }) => data.session)
        .catch(() => null)
    : null;
  if (!endpoint || !session?.access_token) return null;

  let result: StreamAnswer | null = null;
  /** Kept until a first event: a function from before this change answers with plain JSON. */
  let plain: string | null = '';
  const events = createEventReader();
  const take = (chunk: string) => {
    if (plain !== null) plain += chunk;
    for (const raw of events.push(chunk)) {
      plain = null;
      if (isObject(raw) && raw.type === 'result') {
        result = { ok: typeof raw.http_status === 'number' && raw.http_status < 400, body: raw.body ?? null };
      } else if (!result) {
        onEvent(raw);
      }
    }
  };

  let httpOk = false;
  try {
    const response = await fetchImpl(`${endpoint.url}/functions/v1/${fn}`, {
      method: 'POST',
      headers: {
        apikey: endpoint.key,
        authorization: `Bearer ${session.access_token}`,
        'content-type': 'application/json',
        accept: 'text/event-stream',
      },
      body: JSON.stringify(body),
    });
    httpOk = response.ok;
    const reader = response.body?.getReader?.();
    if (!reader) {
      take(`${await response.text()}\n\n`);
    } else {
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) take(decoder.decode(value, { stream: true }));
        // The answer is in: what is left is the connection closing.
        if (result) break;
      }
      if (!result) take(`${decoder.decode()}\n\n`);
    }
  } catch {
    // The connection dropped. An answer that had already arrived still counts.
  }
  if (result) return result;
  if (plain?.trim()) {
    try {
      return { ok: httpOk, body: JSON.parse(plain) };
    } catch {
      // Not an answer (a gateway's error page).
    }
  }
  return { ok: false, body: null };
}
