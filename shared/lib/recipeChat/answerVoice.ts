/**
 * Pinchat's own voice (PIN-245, ADR 046): an answer is read by a voice the server makes, the same in every browser,
 * and by the device's own voice when that can't be had.
 *
 * Framework-free. Each app passes how to fetch a clip and how to play one; the device's voice is the caller's, handed
 * over as `fallback` on every `say`.
 *
 * - A clip that was played is kept for as long as the page lives, so hearing an answer again costs nothing.
 * - `onDone` is called once when the answer was read to its end, by either voice, and never when it was cut off by
 *   `stop` or by the next `say`.
 */
import type { ChatLanguage } from './types';

/** The longest answer the server reads (speak.ts). A longer one goes to the device's voice without asking. */
export const MAX_SPOKEN_CHARS = 900;

export type SpokenAnswer = {
  /** The message's id: the key a clip is kept under. */
  id: string;
  /** Proves the server wrote this answer. Without one there is nothing it will read. */
  ticket: string | null;
  answer: string;
  /** Picks the voice. */
  language: ChatLanguage;
};

/** Plays one clip of sound. `stop` also silences the callbacks of the clip that was playing. */
export type ClipPlayer = {
  play(clip: ArrayBuffer, callbacks: { onDone(): void; onError(): void }): void;
  stop(): void;
};

/**
 * The clip for an answer. `limit`: today's readings are used up, so nothing more is asked for on this page. `never`:
 * the server won't read this answer (not its own, or too long). Null: it failed this time (no connection, a busy
 * provider), and the next try may work.
 */
export type FetchClip = (answer: SpokenAnswer, signal: AbortSignal) => Promise<ArrayBuffer | 'limit' | 'never' | null>;

export type AnswerVoice = {
  /** Whether the server would read this answer at all: it has a ticket and a text of a length it accepts. */
  canRead(answer: SpokenAnswer): boolean;
  /**
   * Stops what is being read and reads this instead. `fallback` reads it with the device's voice and calls the
   * function it is given when it has finished; it is used when the clip can't be had or can't be played.
   */
  say(answer: SpokenAnswer, options: { fallback(done: () => void): void; onDone?(): void }): void;
  stop(): void;
  /** A clip is being fetched or played. False while the device's voice reads: ask that voice. */
  isSpeaking(): boolean;
};

const KEPT_CLIPS = 12;

export function createAnswerVoice(deps: { fetchClip: FetchClip; player: ClipPlayer }): AnswerVoice {
  let generation = 0;
  let busy = false;
  let fetching: AbortController | null = null;
  /** Oldest first. */
  const clips = new Map<string, ArrayBuffer>();
  /** Answers the server won't read: not asked for again on this page. */
  const refused = new Set<string>();
  let limited = false;

  const keep = (id: string, clip: ArrayBuffer) => {
    clips.delete(id);
    clips.set(id, clip);
    while (clips.size > KEPT_CLIPS) clips.delete(clips.keys().next().value as string);
  };

  const canRead = (answer: SpokenAnswer) =>
    answer.ticket !== null && answer.answer.trim().length > 0 && Array.from(answer.answer).length <= MAX_SPOKEN_CHARS && !limited && !refused.has(answer.id);

  const stop = () => {
    generation += 1;
    fetching?.abort();
    fetching = null;
    if (busy) {
      busy = false;
      try {
        deps.player.stop();
      } catch {
        // Nothing to stop.
      }
    }
  };

  return {
    canRead,
    say(answer, options) {
      stop();
      const run = generation;
      const finished = () => {
        if (run === generation) options.onDone?.();
      };
      const toDevice = () => {
        if (run !== generation) return;
        busy = false;
        options.fallback(finished);
      };
      if (!canRead(answer)) {
        toDevice();
        return;
      }

      busy = true;
      const play = (clip: ArrayBuffer) => {
        if (run !== generation) return;
        try {
          deps.player.play(clip, {
            onDone: () => {
              if (run !== generation) return;
              busy = false;
              finished();
            },
            // The clip came but the browser won't play it: the device's voice still can.
            onError: toDevice,
          });
        } catch {
          toDevice();
        }
      };

      const kept = clips.get(answer.id);
      if (kept) {
        play(kept);
        return;
      }
      const abort = new AbortController();
      fetching = abort;
      deps
        .fetchClip(answer, abort.signal)
        .catch(() => null)
        .then((clip) => {
          if (fetching === abort) fetching = null;
          if (run !== generation) return;
          if (clip === 'limit') limited = true;
          if (clip === 'never') refused.add(answer.id);
          if (!clip || typeof clip === 'string' || clip.byteLength === 0) {
            toDevice();
            return;
          }
          keep(answer.id, clip);
          play(clip);
        });
    },
    stop,
    isSpeaking: () => busy,
  };
}
