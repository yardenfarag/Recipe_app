import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { hearingSupported, listen } from "./hearing";

type Result = { isFinal: boolean; 0: { transcript: string } };

/** The browser's recogniser, driven by the test. */
class FakeRecognition {
  static made: FakeRecognition[] = [];
  lang = "";
  continuous = true;
  interimResults = false;
  maxAlternatives = 5;
  onresult: ((event: { results: Result[] }) => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  started = false;
  aborted = false;
  constructor() {
    FakeRecognition.made.push(this);
  }
  start() {
    this.started = true;
  }
  stop() {}
  abort() {
    this.aborted = true;
  }
}

const scope = window as unknown as Record<string, unknown>;
const result = (transcript: string, isFinal: boolean): Result => ({ isFinal, 0: { transcript } });

function hearing() {
  const on = { heard: vi.fn(), said: vi.fn(), ended: vi.fn() };
  const stop = listen("he-IL", on);
  return { on, stop, ear: FakeRecognition.made[FakeRecognition.made.length - 1]! };
}

beforeEach(() => {
  FakeRecognition.made = [];
  scope.webkitSpeechRecognition = FakeRecognition;
});

afterEach(() => {
  delete scope.webkitSpeechRecognition;
  delete scope.SpeechRecognition;
});

describe("hearingSupported", () => {
  it("is true only where the browser can listen", () => {
    expect(hearingSupported()).toBe(true);
    delete scope.webkitSpeechRecognition;
    expect(hearingSupported()).toBe(false);
    scope.SpeechRecognition = FakeRecognition;
    expect(hearingSupported()).toBe(true);
  });
});

describe("listen", () => {
  it("listens for one thing said, in the language asked for", () => {
    const { ear } = hearing();
    expect(ear).toMatchObject({ lang: "he-IL", continuous: false, interimResults: true, maxAlternatives: 1, started: true });
  });

  it("reports words as they arrive, then the whole of it once", () => {
    const { on, ear } = hearing();
    ear.onresult?.({ results: [result("can I", false)] });
    ear.onresult?.({ results: [result("can I use ", true), result(" oat milk", false)] });
    expect(on.heard.mock.calls).toEqual([["can I"], ["can I use oat milk"]]);
    expect(on.said).not.toHaveBeenCalled();

    ear.onresult?.({ results: [result("can I use ", true), result("oat milk", true)] });
    expect(on.said.mock.calls).toEqual([["can I use oat milk"]]);
    // The recogniser ending afterwards is not a second report.
    ear.onend?.();
    expect(on.said).toHaveBeenCalledTimes(1);
    expect(on.ended).not.toHaveBeenCalled();
  });

  it("takes what was heard as said when the recogniser ends without a final result (Safari)", () => {
    const { on, ear } = hearing();
    ear.onresult?.({ results: [result("how long", false)] });
    ear.onend?.();
    expect(on.said.mock.calls).toEqual([["how long"]]);
  });

  it("says why it ended without words: silence, a refused microphone, or anything else", () => {
    const silent = hearing();
    silent.ear.onerror?.({ error: "no-speech" });
    silent.ear.onend?.();
    expect(silent.on.ended.mock.calls).toEqual([["silence"]]);

    const ended = hearing();
    ended.ear.onend?.();
    expect(ended.on.ended.mock.calls).toEqual([["silence"]]);

    for (const code of ["not-allowed", "service-not-allowed"]) {
      const refused = hearing();
      refused.ear.onerror?.({ error: code });
      expect(refused.on.ended.mock.calls).toEqual([["denied"]]);
    }

    for (const code of ["audio-capture", "network", "language-not-supported"]) {
      const broken = hearing();
      broken.ear.onerror?.({ error: code });
      expect(broken.on.ended.mock.calls).toEqual([["failed"]]);
    }
  });

  it("stopping lets the microphone go, and nothing is reported after it", () => {
    const { on, stop, ear } = hearing();
    stop();
    expect(ear.aborted).toBe(true);
    // The browser reports our own stop as an error and an end.
    ear.onerror?.({ error: "aborted" });
    ear.onresult?.({ results: [result("too late", true)] });
    ear.onend?.();
    expect(on.heard).not.toHaveBeenCalled();
    expect(on.said).not.toHaveBeenCalled();
    expect(on.ended).not.toHaveBeenCalled();
  });

  it("throws where the browser can't listen, so the caller can say so", () => {
    delete scope.webkitSpeechRecognition;
    expect(() => listen("en-US", { heard: vi.fn(), said: vi.fn(), ended: vi.fn() })).toThrow();
  });
});
