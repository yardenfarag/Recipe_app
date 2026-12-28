/**
 * Asks for the search by meaning while a cook types (PIN-118, ADR 053): waits until they stop, asks once, drops an
 * answer that comes too late, and remembers the last few. A failure is silent: the words' answers are on screen already.
 *
 * Each app has a small hook around it (`useMeaningSearch`).
 */

import type { MeaningHit } from './librarySearch';
import { searchLibraryByMeaning, SearchLimitError } from './supabase/searchLibrary';

/** Long enough to type on through a sentence, short enough not to be felt as a wait. */
export const TYPING_PAUSE_MS = 400;
const TIMEOUT_MS = 8_000;
/** A recipe saved or changed since then is missed by an older answer. */
const KEEP_MS = 5 * 60_000;
const KEEP_MOST = 30;
/** After the daily limit, before asking again. */
const LIMIT_PAUSE_MS = 30 * 60_000;

export type MeaningState = {
  /** What was last asked for. Null: nothing. */
  query: string | null;
  /** The answer; while one is on its way, the one for the text it grew from. Null: none, or it failed. */
  hits: readonly MeaningHit[] | null;
  searching: boolean;
};

const IDLE: MeaningState = { query: null, hits: null, searching: false };

export type MeaningSearch = ReturnType<typeof createMeaningSearch>;

export function createMeaningSearch(ask: typeof searchLibraryByMeaning = searchLibraryByMeaning, now: () => number = Date.now) {
  let state = IDLE;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let request: AbortController | null = null;
  let pausedUntil = 0;
  const listeners = new Set<() => void>();
  const kept = new Map<string, { at: number; hits: MeaningHit[] }>();

  function set(next: MeaningState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
    request?.abort();
    request = null;
  }

  async function run(query: string) {
    const mine = new AbortController();
    request = mine;
    const timeout = setTimeout(() => mine.abort(), TIMEOUT_MS);
    let hits: MeaningHit[] | null = null;
    try {
      hits = await ask(query, mine.signal);
      kept.set(query, { at: now(), hits });
      if (kept.size > KEEP_MOST) kept.delete(kept.keys().next().value!);
    } catch (error) {
      if (error instanceof SearchLimitError) pausedUntil = now() + LIMIT_PAUSE_MS;
    } finally {
      clearTimeout(timeout);
    }
    // The cook typed on meanwhile, or left.
    if (request !== mine) return;
    request = null;
    set({ query, hits, searching: false });
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** The text to look for, or null for none. Safe to call again with the same one. */
    search(query: string | null) {
      if (query === state.query) return;
      stop();
      if (query === null) return set(IDLE);
      const known = kept.get(query);
      if (known && now() - known.at < KEEP_MS) return set({ query, hits: known.hits, searching: false });
      if (now() < pausedUntil) return set({ query, hits: null, searching: false });
      // Typing on: the last answer stays until the new one is here, so the list doesn't empty and fill at every pause.
      const typingOn = state.query !== null && (query.startsWith(state.query) || state.query.startsWith(query));
      set({ query, hits: typingOn ? state.hits : null, searching: true });
      timer = setTimeout(() => {
        timer = null;
        void run(query);
      }, TYPING_PAUSE_MS);
    },
    /** Stops what is on its way, when the screen goes. A later `search` starts afresh. */
    stop() {
      stop();
      if (state.searching) state = IDLE;
    },
  };
}
