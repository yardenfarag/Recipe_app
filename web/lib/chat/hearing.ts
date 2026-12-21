import type { TalkEars } from "@shared/lib/recipeChat/talk";

/**
 * Ears for Pinchat's conversation mode: the browser's own speech recognition (Chrome, Edge, Safari; not Firefox).
 * The browser asks for the microphone itself, and turns the voice into text with its maker's speech service. Pinch
 * gets the text, never the sound.
 */

type RecognitionResult = { isFinal: boolean; 0?: { transcript: string } };
type RecognitionEvent = { results: ArrayLike<RecognitionResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionConstructor = new () => Recognition;

function recognition(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function hearingSupported(): boolean {
  return recognition() !== null;
}

/** Listens for one thing said, until the speaker pauses. */
export const listen: TalkEars = (language, on) => {
  const Recognizer = recognition();
  if (!Recognizer) throw new Error("speech recognition is unavailable");
  const ear = new Recognizer();
  ear.lang = language;
  ear.continuous = false;
  ear.interimResults = true;
  ear.maxAlternatives = 1;

  let words = "";
  let over = false;
  const finish = (report: () => void) => {
    if (over) return;
    over = true;
    report();
  };

  ear.onresult = (event) => {
    let text = "";
    let whole = event.results.length > 0;
    for (let index = 0; index < event.results.length; index += 1) {
      const result = event.results[index];
      text += result?.[0]?.transcript ?? "";
      if (!result?.isFinal) whole = false;
    }
    words = text.replace(/\s+/g, " ").trim();
    if (over) return;
    if (whole) finish(() => on.said(words));
    else on.heard(words);
  };
  ear.onerror = (event) => {
    const code = event.error ?? "";
    // "aborted" is our own stop. Anything said before the error is reported when the recogniser ends.
    if (code === "aborted") return;
    if (code === "no-speech") finish(() => on.ended("silence"));
    else if (code === "not-allowed" || code === "service-not-allowed") finish(() => on.ended("denied"));
    else finish(() => on.ended("failed"));
  };
  // Safari can end without a final result: what it heard so far is what was said.
  ear.onend = () => finish(() => (words ? on.said(words) : on.ended("silence")));

  ear.start();
  return () => {
    over = true;
    try {
      ear.abort();
    } catch {
      // Already ended.
    }
  };
};
