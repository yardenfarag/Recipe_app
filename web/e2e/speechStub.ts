import type { BrowserContext, Page } from "@playwright/test";

/**
 * The browser's voice and ears, replaced by ones a test drives: no sound, no microphone, and nothing sent to a speech
 * service. For Pinchat's conversation mode (PIN-245).
 *
 * - What would be read out is in `spoken()`. An utterance keeps "speaking" until `finishSpeaking()`.
 * - Pinchat's own voice plays clips from the server through an audio element. That is replaced too: `clips()` counts
 *   the clips played, and one keeps playing until `finishClip()`.
 * - Each go at listening is one fake recogniser. `hear()` gives it words; `hearingError()` ends it with an error.
 */
export async function stubSpeech(target: Page | BrowserContext, options: { ears?: boolean } = {}) {
  await target.addInitScript((withEars: boolean) => {
    type Utterance = { text: string; onend: (() => void) | null; onerror: (() => void) | null };
    const spoken: string[] = [];
    let current: Utterance[] = [];
    let cancels = 0;
    class FakeUtterance {
      lang = "";
      voice: unknown = null;
      volume = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    Object.assign(window, { SpeechSynthesisUtterance: FakeUtterance });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speaking: false,
        pending: false,
        getVoices: () => [
          { voiceURI: "test-en", lang: "en-US", name: "Test", localService: true, default: true },
          { voiceURI: "test-he", lang: "he-IL", name: "Test", localService: true, default: false },
        ],
        speak: (utterance: Utterance) => {
          // The silent one that unlocks Safari.
          if (!utterance.text.trim()) return;
          spoken.push(utterance.text);
          current.push(utterance);
        },
        cancel: () => {
          cancels += 1;
          current = [];
        },
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });

    // The audio element that plays a clip from the server: no decoding, no sound.
    let clips = 0;
    let clipStops = 0;
    /** Ends the clip that is playing, as if it had reached its end. */
    let endClip: (() => void) | null = null;
    class FakeAudio {
      src = "";
      paused = true;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private end: (() => void) | null = null;
      play() {
        // The silent one that unlocks Safari.
        if (this.src.startsWith("data:")) return Promise.resolve();
        this.paused = false;
        clips += 1;
        this.end = () => {
          this.paused = true;
          this.onended?.();
        };
        endClip = this.end;
        return Promise.resolve();
      }
      pause() {
        if (!this.paused) clipStops += 1;
        this.paused = true;
        if (endClip === this.end) endClip = null;
      }
    }
    Object.assign(window, { Audio: FakeAudio });

    type Result = { isFinal: boolean; 0: { transcript: string } };
    class FakeRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((event: { results: Result[] }) => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      state: "new" | "listening" | "over" = "new";
      start() {
        this.state = "listening";
        ears.push(this);
      }
      stop() {
        this.finish();
      }
      abort() {
        this.finish();
      }
      finish() {
        if (this.state !== "listening") return;
        this.state = "over";
        this.onend?.();
      }
    }
    const ears: FakeRecognition[] = [];
    const scope = window as unknown as Record<string, unknown>;
    delete scope.SpeechRecognition;
    delete scope.webkitSpeechRecognition;
    if (withEars) scope.webkitSpeechRecognition = FakeRecognition;

    scope.__speech = {
      spoken: () => spoken,
      cancels: () => cancels,
      /** The reading reaches its end: each piece in turn. */
      finish: () => {
        const run = () => {
          const utterance = current.shift();
          if (!utterance) return;
          utterance.onend?.();
          setTimeout(run, 0);
        };
        run();
      },
      clips: () => clips,
      clipStops: () => clipStops,
      /** The clip reaches its end. */
      finishClip: () => {
        const end = endClip;
        if (!end) throw new Error("no clip is playing");
        endClip = null;
        end();
      },
      ears: () => ears.map((ear) => ({ lang: ear.lang, state: ear.state })),
      hear: (words: string, whole: boolean) => {
        const ear = ears[ears.length - 1];
        if (ear?.state !== "listening") throw new Error("nothing is listening");
        ear.onresult?.({ results: [{ isFinal: whole, 0: { transcript: words } }] });
        if (whole) ear.finish();
      },
      error: (code: string) => {
        const ear = ears[ears.length - 1];
        if (ear?.state !== "listening") throw new Error("nothing is listening");
        ear.onerror?.({ error: code });
        ear.finish();
      },
    };
  }, options.ears ?? true);
}

type Speech = {
  spoken: () => string[];
  cancels: () => number;
  finish: () => void;
  clips: () => number;
  clipStops: () => number;
  finishClip: () => void;
  ears: () => { lang: string; state: "new" | "listening" | "over" }[];
  hear: (words: string, whole: boolean) => void;
  error: (code: string) => void;
};
export const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __speech: Speech }).__speech.spoken());
export const speechCancels = (page: Page) => page.evaluate(() => (window as unknown as { __speech: Speech }).__speech.cancels());
export const finishSpeaking = (page: Page) => page.evaluate(() => (window as unknown as { __speech: Speech }).__speech.finish());
/** Clips played in Pinchat's own voice so far. */
export const clips = (page: Page) => page.evaluate(() => (window as unknown as { __speech: Speech }).__speech.clips());
export const clipStops = (page: Page) => page.evaluate(() => (window as unknown as { __speech: Speech }).__speech.clipStops());
export const finishClip = (page: Page) => page.evaluate(() => (window as unknown as { __speech: Speech }).__speech.finishClip());
export const ears = (page: Page) => page.evaluate(() => (window as unknown as { __speech: Speech }).__speech.ears());
/** Words reach the recogniser. `whole`: the speaker paused, so this is all of it. */
export const hear = (page: Page, words: string, whole = true) =>
  page.evaluate(([said, final]) => (window as unknown as { __speech: Speech }).__speech.hear(said as string, final as boolean), [words, whole] as const);
export const hearingError = (page: Page, code: string) => page.evaluate((error) => (window as unknown as { __speech: Speech }).__speech.error(error), code);
