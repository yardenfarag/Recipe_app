/**
 * Conversation mode (PIN-245): the cook talks to Pinchat and it answers out loud, with hands in the dough.
 *
 * One loop: listen, send what was said, read the answer, listen again. The reading can begin while the answer is
 * still being written, so the cook hears the first sentence as soon as it is there. It never listens while it is
 * reading, or the microphone would hear the answer. It turns itself off when it stays quiet for a while, when the
 * microphone can't be used, and when a question isn't answered, and says why.
 *
 * Framework-free: the platform gives it ears (the browser's speech recognition), a way to ask and a way to read.
 */

export type TalkPhase = 'off' | 'listening' | 'thinking' | 'speaking';

/**
 * Why it turned itself off:
 * - `no_mic`: the cook said no to the microphone, or there isn't one.
 * - `quiet`: nobody spoke for a while.
 * - `too_long`: what was said is longer than a question may be. It is put in the box to shorten.
 * - `not_answered`: the question failed or the day's questions ran out. The conversation says which.
 */
export type TalkEnd = 'no_mic' | 'quiet' | 'too_long' | 'not_answered';

export type TalkState = {
  phase: TalkPhase;
  /** What has been heard so far, while listening; the question, while it is answered. */
  heard: string;
  /** Set when it turned itself off, until it is started again. */
  ended: TalkEnd | null;
};

/** How one go at listening ended without words: nobody spoke, the microphone is refused or missing, or it broke. */
export type HearingEnd = 'silence' | 'denied' | 'failed';

/**
 * Listens for one thing said, in `language`. `heard` as words arrive, then exactly one of `said` (the whole of it)
 * or `ended`. Returns how to stop listening; nothing is called after that.
 */
export type TalkEars = (
  language: string,
  on: { heard: (words: string) => void; said: (words: string) => void; ended: (why: HearingEnd) => void },
) => () => void;

export type TalkAsked = 'answered' | 'too_long' | 'not_answered';

/** What the platform gives the loop. */
export type TalkHands = {
  listen: TalkEars;
  /** The language to listen in, as a tag ("he-IL"). */
  language: string;
  /**
   * Sends what was said. Resolves when the whole answer is here. `reading` is called if the answer starts being read
   * aloud before that: from then on the cook can cut in.
   */
  ask: (question: string, reading: () => void) => Promise<TalkAsked>;
  /**
   * Reads the answer that just came, or goes on with the reading that began while it was written. `done` when it was
   * read to its end, or at once when it can't be read.
   */
  read: (done: () => void) => void;
  /** Stops reading. */
  hush: () => void;
};

export type Talk = {
  getState(): TalkState;
  subscribe(listener: () => void): () => void;
  /** New hands for the rounds to come: the app's language, the recipe's servings and the voices change under it. */
  use(hands: TalkHands): void;
  start(): void;
  /** Stops the answer being read and listens at once. */
  cutIn(): void;
  /** Starts listening afresh when it is listening now: the language to listen in has just changed. */
  listenAgain(): void;
  stop(): void;
};

/** Listening gives up after this long without a word. A microphone left open is a microphone people forget. */
export const TALK_QUIET_MS = 60_000;

const OFF: TalkState = { phase: 'off', heard: '', ended: null };

export function createTalk(first: TalkHands, options: { now?: () => number; quietMs?: number } = {}): Talk {
  const now = options.now ?? Date.now;
  const quietMs = options.quietMs ?? TALK_QUIET_MS;
  let hands = first;

  let state: TalkState = OFF;
  const listeners = new Set<() => void>();
  // Every start, stop and cut-in is a new round: whatever an older round still reports is ignored.
  let round = 0;
  let stopListening: (() => void) | null = null;
  let quietSince = 0;

  const set = (next: TalkState) => {
    if (next.phase === state.phase && next.heard === state.heard && next.ended === state.ended) return;
    state = next;
    for (const listener of listeners) listener();
  };

  const deaf = () => {
    const stop = stopListening;
    stopListening = null;
    try {
      stop?.();
    } catch {
      // Already stopped.
    }
  };

  const end = (why: TalkEnd | null) => {
    round += 1;
    deaf();
    set({ phase: 'off', heard: '', ended: why });
  };

  const listen = (mine: number) => {
    set({ phase: 'listening', heard: '', ended: null });
    let over = false;
    const finish = () => {
      if (mine !== round || over) return false;
      over = true;
      stopListening = null;
      return true;
    };
    const quiet = () => {
      if (now() - quietSince >= quietMs) end('quiet');
      else listen(mine);
    };
    try {
      stopListening = hands.listen(hands.language, {
        heard: (words) => {
          if (mine === round && !over) set({ phase: 'listening', heard: words, ended: null });
        },
        said: (words) => {
          if (!finish()) return;
          const question = words.trim();
          if (question) void answer(mine, question);
          else quiet();
        },
        ended: (why) => {
          if (!finish()) return;
          if (why === 'silence') quiet();
          else end('no_mic');
        },
      });
    } catch {
      if (finish()) end('no_mic');
    }
  };

  const answer = async (mine: number, question: string) => {
    set({ phase: 'thinking', heard: question, ended: null });
    let asked: TalkAsked;
    let early = false;
    try {
      asked = await hands.ask(question, () => {
        if (mine !== round || state.phase !== 'thinking') return;
        early = true;
        set({ phase: 'speaking', heard: '', ended: null });
      });
    } catch {
      asked = 'not_answered';
    }
    if (mine !== round) return;
    if (asked !== 'answered') {
      // Half an answer that then failed is not read to its end.
      if (early) hands.hush();
      end(asked);
      return;
    }
    set({ phase: 'speaking', heard: '', ended: null });
    const again = () => {
      if (mine !== round || state.phase !== 'speaking') return;
      quietSince = now();
      listen(mine);
    };
    try {
      hands.read(again);
    } catch {
      again();
    }
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    use(next) {
      hands = next;
    },
    start() {
      if (state.phase !== 'off') return;
      round += 1;
      quietSince = now();
      listen(round);
    },
    cutIn() {
      if (state.phase !== 'speaking') return;
      round += 1;
      hands.hush();
      quietSince = now();
      listen(round);
    },
    listenAgain() {
      if (state.phase !== 'listening') return;
      round += 1;
      deaf();
      listen(round);
    },
    stop() {
      if (state.phase === 'off') {
        set(OFF);
        return;
      }
      const wasReading = state.phase === 'speaking';
      end(null);
      if (wasReading) hands.hush();
    },
  };
}
