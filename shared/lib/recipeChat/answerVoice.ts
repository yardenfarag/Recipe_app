/**
 * Pinchat's own voice (PIN-245, ADR 046): an answer is read by a voice the server makes, the same in every browser,
 * and by the device's own voice when that can't be had.
 *
 * An answer is read in pieces, usually its sentences, each as it arrives: the first one is heard while the rest is
 * still being written. A reading takes pieces until it is told there are no more.
 *
 * Framework-free. Each app passes how to fetch a clip and how to play one; the device's voice is the caller's, handed
 * over as `fallback` with every reading.
 *
 * - The clips of the pieces to come are fetched while the one before them plays, so there is no wait between them.
 * - A clip that was fetched is kept for as long as the page lives, so hearing an answer again costs nothing.
 * - When one piece can't be had in Pinchat's voice, the device's voice reads it and the rest of that reading: one
 *   answer is not read in two voices taking turns.
 * - `onDone` is called once when the last piece was read, by either voice, and never when the reading was cut off by
 *   `stop` or by the next reading.
 */
import type { ChatLanguage } from './types';

/** The longest text the server reads at once (speak.ts). A longer one goes to the device's voice without asking. */
export const MAX_SPOKEN_CHARS = 900;

export type SpokenPiece = {
  /** The key its clip is kept under: the message it belongs to, and where in it. */
  key: string;
  /**
   * Proves the server wrote these words: the pass of one sentence, or the ticket of a whole answer. Without one
   * there is nothing the server will read, and the device's voice does.
   */
  proof: string | null;
  text: string;
};

/** Plays one clip of sound. `stop` also silences the callbacks of the clip that was playing. */
export type ClipPlayer = {
  play(clip: ArrayBuffer, callbacks: { onDone(): void; onError(): void }): void;
  stop(): void;
};

/**
 * The clip for a piece. `limit`: today's readings are used up, so nothing more is asked for on this page. `never`:
 * the server won't read this piece (not its own, or too long). Null: it failed this time (no connection, a busy
 * provider), and the next try may work.
 */
export type FetchClip = (piece: SpokenPiece, language: ChatLanguage, signal: AbortSignal) => Promise<ArrayBuffer | 'limit' | 'never' | null>;

export type Reading = {
  /** One more piece, read after those before it. Its clip is fetched at once. */
  add(piece: SpokenPiece): void;
  /** No more pieces will come: `onDone` is called when the last one was read. */
  end(): void;
};

export type AnswerVoice = {
  /** Whether the server would read this piece at all: it has a proof and a text of a length it accepts. */
  canRead(piece: SpokenPiece): boolean;
  /**
   * Stops what is being read and starts a new reading, in the voice for `language`. `fallback` reads one piece with
   * the device's voice and calls the function it is given when it has finished. `onPiece` is called as the reading
   * reaches each piece, in either voice, so the words on screen can keep step with it.
   */
  read(options: { language: ChatLanguage; fallback(text: string, done: () => void): void; onPiece?(piece: SpokenPiece): void; onDone?(): void }): Reading;
  stop(): void;
  /** A reading is under way: a clip is being fetched or played, the device's voice reads, or more pieces are awaited. */
  isSpeaking(): boolean;
};

/** About ten answers. */
const KEPT_CLIPS = 40;

export function createAnswerVoice(deps: { fetchClip: FetchClip; player: ClipPlayer }): AnswerVoice {
  let generation = 0;
  let busy = false;
  let playing = false;
  const fetching = new Set<AbortController>();
  /** Oldest first. */
  const clips = new Map<string, ArrayBuffer>();
  /** Pieces the server won't read: not asked for again on this page. */
  const refused = new Set<string>();
  let limited = false;

  const keep = (key: string, clip: ArrayBuffer) => {
    clips.delete(key);
    clips.set(key, clip);
    while (clips.size > KEPT_CLIPS) clips.delete(clips.keys().next().value as string);
  };

  const canRead = (piece: SpokenPiece) =>
    piece.proof !== null && piece.text.trim().length > 0 && Array.from(piece.text).length <= MAX_SPOKEN_CHARS && !limited && !refused.has(piece.key);

  const stop = () => {
    generation += 1;
    for (const abort of fetching) abort.abort();
    fetching.clear();
    busy = false;
    if (playing) {
      playing = false;
      try {
        deps.player.stop();
      } catch {
        // Nothing to stop.
      }
    }
  };

  return {
    canRead,
    read(options) {
      stop();
      const run = generation;
      const live = () => run === generation;
      busy = true;

      type Waiting = { piece: SpokenPiece; clip: Promise<ArrayBuffer | null> | null };
      const pieces: Waiting[] = [];
      let at = 0;
      let reading = false;
      let ended = false;
      // Set by the first piece Pinchat's voice can't read: the device's voice reads from there to the end.
      let deviceOnly = false;

      const clipFor = (piece: SpokenPiece): Promise<ArrayBuffer | null> | null => {
        if (deviceOnly || !canRead(piece)) return null;
        const kept = clips.get(piece.key);
        if (kept) return Promise.resolve(kept);
        const abort = new AbortController();
        fetching.add(abort);
        return deps
          .fetchClip(piece, options.language, abort.signal)
          .catch(() => null)
          .then((clip) => {
            fetching.delete(abort);
            if (clip === 'limit') limited = true;
            if (clip === 'never') refused.add(piece.key);
            if (!clip || typeof clip === 'string' || clip.byteLength === 0) return null;
            keep(piece.key, clip);
            return clip;
          });
      };

      const next = () => {
        if (!live()) return;
        reading = false;
        playing = false;
        at += 1;
        pump();
      };
      const byDevice = (piece: SpokenPiece) => {
        if (!live()) return;
        deviceOnly = true;
        playing = false;
        options.onPiece?.(piece);
        try {
          options.fallback(piece.text, next);
        } catch {
          next();
        }
      };
      const pump = () => {
        if (!live() || reading) return;
        const waiting = pieces[at];
        if (!waiting) {
          if (!ended) return;
          busy = false;
          options.onDone?.();
          return;
        }
        reading = true;
        if (!waiting.clip || deviceOnly) {
          byDevice(waiting.piece);
          return;
        }
        void waiting.clip.then((clip) => {
          if (!live()) return;
          if (!clip || deviceOnly) {
            byDevice(waiting.piece);
            return;
          }
          options.onPiece?.(waiting.piece);
          try {
            playing = true;
            // The clip came but the browser won't play it: the device's voice still can.
            deps.player.play(clip, { onDone: next, onError: () => byDevice(waiting.piece) });
          } catch {
            byDevice(waiting.piece);
          }
        });
      };

      return {
        add(piece) {
          if (!live() || ended || !piece.text.trim()) return;
          pieces.push({ piece, clip: clipFor(piece) });
          pump();
        },
        end() {
          if (!live() || ended) return;
          ended = true;
          pump();
        },
      };
    },
    stop,
    isSpeaking: () => busy,
  };
}
