/**
 * Cook mode's "read aloud": which voice reads a step, how the text is cut up, and a small queue that speaks
 * one piece after another. The speech engine itself comes from each app (expo-speech on mobile,
 * `speechSynthesis` on web), passed in as a `SpeechEngine`.
 */

/** A voice as both apps see it. `id` is what the engine needs to pick it (identifier / voiceURI). */
export type ReadAloudVoice = {
  id: string;
  /** BCP 47 tag as the platform reports it: "en-US", "he_IL", "iw-IL"… */
  language: string;
  name?: string;
  /** iOS "Enhanced" voices sound much better than the defaults. */
  enhanced?: boolean;
  /** Web: false means the browser sends the text to a server to be spoken. */
  local?: boolean;
  /** Web: the browser's default voice. */
  isDefault?: boolean;
};

/** The tag we ask for when a device lists no voices (or we have none picked). */
const LANGUAGE_TAGS: Record<string, string> = {
  en: 'en-US',
  he: 'he-IL',
  ar: 'ar',
  es: 'es-ES',
  ru: 'ru-RU',
  de: 'de-DE',
  fr: 'fr-FR',
};

/** "he-IL" → "he". Old Java locales call Hebrew "iw", and some Android voices still do. */
export function baseLanguage(tag: string): string {
  const base = tag.trim().split(/[-_]/)[0]?.toLowerCase() ?? '';
  return base === 'iw' ? 'he' : base;
}

export function speechLanguageTag(code: string): string {
  return LANGUAGE_TAGS[baseLanguage(code)] ?? code;
}

/**
 * Voices nobody wants a recipe read in: Apple's joke voices ("Bad News", "Zarvox"), its first robots ("Fred") and the
 * "Eloquence" set made for screen readers at speed ("Eddy (English (US))"). Apple lists them beside the real ones.
 */
const NOVELTY_NAMES =
  /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|jester|junior|kathy|organ|pipe organ|princess|ralph|superstar|trinoids|whisper|wobble|zarvox)$|^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley) \(/i;

/** Warm, unhurried voices, where a device has several of the same quality (Edge lists a dozen for English, one of them a child). */
const WARM_NAMES =
  /(^|[\s._-])(ava|aria|jenny|samantha|hila|carmit|elvira|m[oó]nica|paulina|svetlana|milena|zariyah|salma|katja|denise|am[eé]lie)([\s._-]|$)/i;

/** 3: the new natural-sounding voices. 2: a better-than-basic voice. 1: the basic voice of the device. */
function voiceQuality(voice: ReadAloudVoice): number {
  const label = `${voice.name ?? ''} ${voice.id}`.toLowerCase();
  if (/natural|neural|premium/.test(label)) return 3;
  // Chrome's "Google …" voices come from Google's servers and sound far better than the ones Windows ships.
  if (voice.enhanced || /enhanced|siri/.test(label) || /^google /i.test(voice.name ?? '')) return 2;
  return 1;
}

/**
 * The most pleasant voice for a language, or null when the device has none. Never a joke or robot voice while there
 * is another. Then, in order: how natural it sounds, the usual region ("he-IL" for Hebrew), a voice known to be
 * warm, a voice on the device over one streamed from a server, and the browser's default.
 *
 * Quality comes before "on the device" since 21 December 2026: Windows' own voices are the robotic ones, and the
 * browsers' better voices are streamed. A streamed voice sends the words it reads to the browser's maker.
 */
export function pickVoice(voices: readonly ReadAloudVoice[], code: string): ReadAloudVoice | null {
  const base = baseLanguage(code);
  const preferredTag = speechLanguageTag(code).toLowerCase();
  const score = (voice: ReadAloudVoice) => {
    const tag = voice.language.replace('_', '-').toLowerCase();
    const name = voice.name ?? '';
    return (
      (NOVELTY_NAMES.test(name.trim()) || /eloquence/i.test(voice.id) ? -1000 : 0) +
      voiceQuality(voice) * 100 +
      (tag === preferredTag ? 40 : 0) +
      (WARM_NAMES.test(name) ? 20 : 0) +
      (voice.local === false ? 0 : 10) +
      (voice.isDefault ? 5 : 0)
    );
  };
  let best: ReadAloudVoice | null = null;
  for (const voice of voices) {
    if (baseLanguage(voice.language) !== base) continue;
    if (!best || score(voice) > score(best)) best = voice;
  }
  return best;
}

/**
 * What read aloud can do for a language on this device:
 * - "ready": there is a voice for it.
 * - "unknown": the device listed no voices at all (some Android engines, before they warm up). We still try,
 *   with the language tag only.
 * - "missing": the device lists voices, none for this language. Don't read Hebrew with an English voice.
 */
export type VoiceAvailability = { status: 'ready'; voice: ReadAloudVoice } | { status: 'unknown' } | { status: 'missing' };

export function voiceAvailability(voices: readonly ReadAloudVoice[] | null, code: string): VoiceAvailability {
  if (!voices || voices.length === 0) return { status: 'unknown' };
  const voice = pickVoice(voices, code);
  return voice ? { status: 'ready', voice } : { status: 'missing' };
}

const SENTENCE_END = new Set(['.', '!', '?', '؟', '۔', '…']);
const SOFT_BREAK = new Set([',', ';', ':', '،', '؛']);

/** Splits after any of `marks` that is followed by a space (so "1.5 cups" stays whole) and at line breaks. */
function splitAfter(text: string, marks: Set<string>): string[] {
  const parts: string[] = [];
  let current = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i] ?? '';
    if (char === '\n') {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
    const following = text[i + 1];
    if (marks.has(char) && (following === undefined || /\s/.test(following))) {
      parts.push(current);
      current = '';
    }
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/**
 * Cuts text into pieces short enough to speak in one go. Chrome stops long utterances with its online voices
 * after about 15 seconds, and engines have input limits, so we speak sentence by sentence; a very long
 * sentence is cut at commas, then at spaces.
 */
export function splitForSpeech(text: string, maxLength = 200): string[] {
  const pieces: string[] = [];
  const pushLong = (sentence: string) => {
    if (sentence.length <= maxLength) {
      pieces.push(sentence);
      return;
    }
    let current = '';
    const parts = splitAfter(sentence, SOFT_BREAK).flatMap((part) => (part.length <= maxLength ? [part] : part.split(/\s+/)));
    for (const part of parts) {
      if (!part) continue;
      const next = current ? `${current} ${part}` : part;
      if (next.length > maxLength && current) {
        pieces.push(current);
        current = part;
      } else {
        current = next;
      }
    }
    if (current) pieces.push(current);
  };
  for (const sentence of splitAfter(text, SENTENCE_END)) pushLong(sentence);
  return pieces;
}

/**
 * The words read for a step. The "Step 2 of 6" label is in the app's language and the step in the recipe's,
 * so the label is only read when both are the same language: one voice reads it all, and a Hebrew voice never
 * has to read English.
 */
export function stepSpeech({
  text,
  label,
  textLanguage,
  labelLanguage,
}: {
  text: string;
  label: string;
  textLanguage: string;
  labelLanguage: string;
}): string {
  const body = text.trim();
  if (baseLanguage(textLanguage) !== baseLanguage(labelLanguage)) return body;
  return `${label}. ${body}`;
}

/** What each app gives the queue: speak one piece, and stop everything. */
export type SpeechEngine = {
  speak: (
    text: string,
    options: { language: string; voiceId?: string; onDone: () => void; onError: () => void },
  ) => void;
  stop: () => void;
};

export type SpeechQueue = {
  /**
   * Stops what is being read and reads this instead. `onDone` is called once when it has all been read (or can't be
   * read at all), and never when it was cut off by `stop` or by the next `say`.
   */
  say: (text: string, language: string, voice?: ReadAloudVoice | null, onDone?: () => void) => void;
  /** Reads this after whatever is being read now (a finished timer doesn't cut a step off). */
  append: (text: string, language: string, voice?: ReadAloudVoice | null) => void;
  stop: () => void;
  isSpeaking: () => boolean;
};

type Piece = { text: string; language: string; voiceId?: string };

/**
 * Speaks pieces one after another. Every stop bumps a generation number, so callbacks from speech that was
 * cut off (engines report a cancelled utterance as done or as an error) can't start the next piece.
 */
export function createSpeechQueue(engine: SpeechEngine): SpeechQueue {
  let generation = 0;
  let pending: Piece[] = [];
  let speaking = false;
  let whenDone: (() => void) | null = null;

  const ranOut = () => {
    const done = whenDone;
    whenDone = null;
    done?.();
  };

  const toPieces = (text: string, language: string, voice?: ReadAloudVoice | null): Piece[] => {
    const tag = voice?.language ?? speechLanguageTag(language);
    return splitForSpeech(text).map((piece) => ({ text: piece, language: tag, voiceId: voice?.id }));
  };

  const next = (run: number) => {
    if (run !== generation) return;
    const piece = pending.shift();
    if (!piece) {
      speaking = false;
      ranOut();
      return;
    }
    speaking = true;
    const finished = () => next(run);
    try {
      engine.speak(piece.text, { language: piece.language, voiceId: piece.voiceId, onDone: finished, onError: finished });
    } catch {
      pending = [];
      speaking = false;
      ranOut();
    }
  };

  const stop = () => {
    generation += 1;
    pending = [];
    whenDone = null;
    if (speaking) {
      speaking = false;
      try {
        engine.stop();
      } catch {
        // Nothing to stop.
      }
    }
  };

  return {
    say(text, language, voice, onDone) {
      stop();
      whenDone = onDone ?? null;
      pending = toPieces(text, language, voice);
      next(generation);
    },
    append(text, language, voice) {
      pending.push(...toPieces(text, language, voice));
      if (!speaking) next(generation);
    },
    stop,
    isSpeaking: () => speaking,
  };
}

/** The device setting's storage key, the same on mobile and web. Stored as "on" or "off". */
export const READ_ALOUD_STORAGE_KEY = 'pinch:cookReadAloud';
