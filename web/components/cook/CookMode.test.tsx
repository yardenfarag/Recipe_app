import { DirectionProvider } from "@radix-ui/react-direction";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CookMode, type CookModeIngredients, type CookModeTimers } from "@/components/cook/CookMode";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

const steps = [
  { step: 1, text: "Whisk the flour and milk." },
  { step: 2, text: "Rest the batter for 10 minutes." },
  { step: 3, text: "Cook on a hot pan." },
];

function noTimers(overrides: Partial<CookModeTimers> = {}): CookModeTimers {
  return { timers: [], now: 0, start: vi.fn(), stop: vi.fn(), ...overrides };
}

function Harness({
  dir = "ltr",
  onCooked,
  timers = noTimers(),
  onClose = vi.fn(),
  contentLanguage = "en",
  ingredients,
}: {
  dir?: "ltr" | "rtl";
  onCooked?: () => void;
  timers?: CookModeTimers;
  onClose?: () => void;
  contentLanguage?: string;
  ingredients?: CookModeIngredients;
}) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(true);
  return (
    <I18nextProvider i18n={i18n}>
      <DirectionProvider dir={dir}>
        <TooltipProvider>
          <CookMode
            open={open}
            onOpenChange={(next) => {
              setOpen(next);
              if (!next) onClose();
            }}
            title="Fluffy Pancakes"
            steps={steps}
            ingredients={ingredients}
            direction="ltr"
            contentLanguage={contentLanguage}
            index={index}
            onIndexChange={setIndex}
            timers={timers}
            onCooked={onCooked}
          />
        </TooltipProvider>
      </DirectionProvider>
    </I18nextProvider>
  );
}

const stepText = () => screen.getByTestId("cook-mode-step").textContent;
const dialog = () => screen.getByRole("dialog", { name: "Fluffy Pancakes" });

afterEach(() => {
  Reflect.deleteProperty(navigator, "wakeLock");
  Reflect.deleteProperty(window, "speechSynthesis");
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

class FakeUtterance {
  lang = "";
  voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}

/** A stand-in for the browser's speechSynthesis: records what would be spoken. */
function stubSpeech(voices: { voiceURI: string; lang: string; name?: string; localService?: boolean; default?: boolean }[]) {
  const spoken: FakeUtterance[] = [];
  const synth = {
    speak: vi.fn((utterance: FakeUtterance) => spoken.push(utterance)),
    cancel: vi.fn(),
    getVoices: () => voices.map((voice) => ({ name: voice.voiceURI, localService: true, default: false, ...voice })),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  return { synth, spoken, texts: () => spoken.map((utterance) => utterance.text) };
}

const speaker = () => screen.getByRole("button", { name: "Read steps aloud" });

describe("CookMode", () => {
  it("shows one step at a time, with Next and Back", () => {
    render(<Harness />);
    expect(dialog()).toBeDefined();
    expect(screen.getByText("Step 1 of 3")).toBeDefined();
    expect(stepText()).toBe("Whisk the flour and milk.");
    expect(screen.getByRole("button", { name: "Back" }).hasAttribute("disabled")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(stepText()).toBe("Rest the batter for 10 minutes.");
    expect(screen.getByText("Step 2 of 3")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(stepText()).toBe("Whisk the flour and milk.");
  });

  it("jumps to a step from the progress bar", () => {
    render(<Harness />);
    const segments = screen.getAllByRole("button", { name: /web\.cook\.goToStep|Go to step/ });
    expect(segments).toHaveLength(3);
    fireEvent.click(segments[2]);
    expect(stepText()).toBe("Cook on a hot pan.");
    expect(segments[2].getAttribute("aria-current")).toBe("step");
  });

  it("moves with the arrow keys, Space and Home/End", () => {
    render(<Harness />);
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    expect(stepText()).toBe("Rest the batter for 10 minutes.");
    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    expect(stepText()).toBe("Whisk the flour and milk.");
    fireEvent.keyDown(dialog(), { key: " " });
    expect(stepText()).toBe("Rest the batter for 10 minutes.");
    fireEvent.keyDown(dialog(), { key: "End" });
    expect(stepText()).toBe("Cook on a hot pan.");
    fireEvent.keyDown(dialog(), { key: "Home" });
    expect(stepText()).toBe("Whisk the flour and milk.");
  });

  it("in a right-to-left app, the left arrow goes forward", () => {
    render(<Harness dir="rtl" />);
    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    expect(stepText()).toBe("Rest the batter for 10 minutes.");
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    expect(stepText()).toBe("Whisk the flour and milk.");
  });

  it("finishes on a last screen with I cooked this, which also closes", () => {
    const onCooked = vi.fn();
    const onClose = vi.fn();
    render(<Harness onCooked={onCooked} onClose={onClose} />);
    fireEvent.keyDown(dialog(), { key: "End" });
    fireEvent.click(screen.getByRole("button", { name: /web\.cook\.finish|Finish/ }));
    expect(screen.getByRole("heading", { name: "That’s it" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "I cooked this" }));
    expect(onCooked).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("starts over from the last screen", () => {
    render(<Harness />);
    fireEvent.keyDown(dialog(), { key: "End" });
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    expect(screen.queryByRole("button", { name: "I cooked this" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /web\.cook\.startOver|Start over/ }));
    expect(stepText()).toBe("Whisk the flour and milk.");
  });

  it("offers a timer for a time in the step, and shows running ones", () => {
    const start = vi.fn();
    const timers = noTimers({
      start,
      now: 0,
      timers: [{ id: "a", label: "10 minutes", step: 2, seconds: 600, endsAt: 125_000 }],
    });
    render(<Harness timers={timers} />);
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: "Start 10 minutes timer" }));
    expect(start).toHaveBeenCalledWith("10 minutes", 600, 2);
    expect(screen.getByRole("timer").textContent).toBe("2:05");
  });

  it("closes with the close button", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Close cook mode" }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the screen awake where the browser allows", async () => {
    const release = vi.fn(() => Promise.resolve());
    const request = vi.fn(() => Promise.resolve({ released: false, release, addEventListener: vi.fn() }));
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    render(<Harness />);
    await act(async () => {});
    expect(request).toHaveBeenCalledWith("screen");
    expect(screen.getByText(/web\.cook\.screenOn|Screen stays on/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Close cook mode" }));
    expect(release).toHaveBeenCalled();
  });
});

describe("CookMode ingredients (PIN-260)", () => {
  const ingredients = { makes: "4 servings", list: <p>2 cups flour</p> };
  const openList = () => fireEvent.click(screen.getByRole("button", { name: "Ingredients" }));
  const list = () => screen.queryByRole("dialog", { name: "Ingredients" });

  it("has no button where the recipe lists none", () => {
    render(<Harness />);
    expect(screen.queryByRole("button", { name: "Ingredients" })).toBeNull();
  });

  it("opens over the step, and no key in it moves the step", () => {
    render(<Harness ingredients={ingredients} />);
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    openList();
    expect(list()?.textContent).toContain("2 cups flour");
    expect(list()?.textContent).toContain("4 servings");
    for (const key of ["ArrowRight", "ArrowLeft", " ", "PageDown", "End"]) fireEvent.keyDown(screen.getByText("2 cups flour"), { key });
    expect(stepText()).toBe("Rest the batter for 10 minutes.");
  });

  it("Escape closes the list and leaves cook mode open", () => {
    const onClose = vi.fn();
    render(<Harness ingredients={ingredients} onClose={onClose} />);
    openList();
    fireEvent.keyDown(list()!, { key: "Escape" });
    expect(list()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog()).toBeDefined();
  });

  it("goes on reading aloud, and keeps the running timer in view", () => {
    const speech = stubSpeech([{ voiceURI: "samantha", lang: "en-US" }]);
    const timers = noTimers({ timers: [{ id: "a", label: "10 minutes", step: 2, seconds: 600, endsAt: 125_000 }] });
    render(<Harness ingredients={ingredients} timers={timers} />);
    fireEvent.click(speaker());
    speech.synth.cancel.mockClear();
    openList();
    expect(speech.synth.cancel).not.toHaveBeenCalled();
    act(() => speech.spoken[0]?.onend?.());
    expect(speech.texts()).toEqual(["Step 1 of 3.", "Whisk the flour and milk."]);
    expect(within(list()!).getByRole("timer").textContent).toBe("2:05");
  });
});

describe("CookMode read aloud", () => {
  it("has no speaker button where the browser can't speak", () => {
    render(<Harness />);
    expect(screen.queryByRole("button", { name: "Read steps aloud" })).toBeNull();
  });

  it("reads the step when turned on, then each new step, in the recipe's voice", () => {
    const speech = stubSpeech([
      { voiceURI: "samantha", lang: "en-US" },
      { voiceURI: "carmit", lang: "he-IL" },
    ]);
    render(<Harness />);
    expect(speaker().getAttribute("aria-pressed")).toBe("false");
    expect(speech.synth.speak).not.toHaveBeenCalled();

    fireEvent.click(speaker());
    expect(speaker().getAttribute("aria-pressed")).toBe("true");
    expect(speech.texts()).toEqual(["Step 1 of 3."]);
    expect(speech.spoken[0]?.lang).toBe("en-US");
    expect((speech.spoken[0]?.voice as { voiceURI: string }).voiceURI).toBe("samantha");
    // The next sentence is queued until the first is done.
    act(() => speech.spoken[0]?.onend?.());
    expect(speech.texts()).toEqual(["Step 1 of 3.", "Whisk the flour and milk."]);

    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(speech.synth.cancel).toHaveBeenCalled();
    expect(speech.texts().at(-1)).toBe("Step 2 of 3.");
    expect(window.localStorage.getItem("pinch:cookReadAloud")).toBe("on");
  });

  it("reads again on request, and stops when turned off or closed", () => {
    const speech = stubSpeech([{ voiceURI: "samantha", lang: "en-US" }]);
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(speaker());
    const before = speech.spoken.length;
    fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    expect(speech.spoken.length).toBe(before + 1);
    expect(speech.texts().at(-1)).toBe("Step 1 of 3.");

    fireEvent.click(speaker());
    expect(speech.synth.cancel).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Read again" })).toBeNull();
    expect(window.localStorage.getItem("pinch:cookReadAloud")).toBe("off");

    fireEvent.click(speaker());
    speech.synth.cancel.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Close cook mode" }));
    expect(speech.synth.cancel).toHaveBeenCalled();
  });

  it("remembers the choice and stops when the tab is hidden", () => {
    window.localStorage.setItem("pinch:cookReadAloud", "on");
    const speech = stubSpeech([{ voiceURI: "samantha", lang: "en-US" }]);
    render(<Harness />);
    expect(speaker().getAttribute("aria-pressed")).toBe("true");
    expect(speech.texts()).toEqual(["Step 1 of 3."]);

    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    fireEvent(document, new Event("visibilitychange"));
    expect(speech.synth.cancel).toHaveBeenCalled();
    Reflect.deleteProperty(document, "visibilityState");
  });

  it("only reads the step text when the recipe is in another language than the app", () => {
    const speech = stubSpeech([
      { voiceURI: "samantha", lang: "en-US" },
      { voiceURI: "carmit", lang: "he-IL" },
    ]);
    render(<Harness contentLanguage="he" />);
    fireEvent.click(speaker());
    expect(speech.texts()).toEqual(["Whisk the flour and milk."]);
    expect(speech.spoken[0]?.lang).toBe("he-IL");
  });

  it("is greyed out with the reason when there is no voice for the recipe's language", () => {
    const speech = stubSpeech([{ voiceURI: "samantha", lang: "en-US" }]);
    render(<Harness contentLanguage="he" />);
    const button = screen.getByRole("button", { name: "No Hebrew voice on this device" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    expect(speech.synth.speak).not.toHaveBeenCalled();
  });

  it("reads a finished timer after the step instead of cutting it off", () => {
    const speech = stubSpeech([{ voiceURI: "samantha", lang: "en-US" }]);
    const running = noTimers({ now: 0, timers: [{ id: "a", label: "10 minutes", step: 1, seconds: 600, endsAt: 600_000 }] });
    const { rerender } = render(<Harness timers={running} />);
    fireEvent.click(speaker());
    expect(speech.texts()).toEqual(["Step 1 of 3."]);
    speech.synth.cancel.mockClear();

    rerender(<Harness timers={{ ...running, now: 600_000 }} />);
    expect(speech.synth.cancel).not.toHaveBeenCalled();
    act(() => speech.spoken[0]?.onend?.());
    act(() => speech.spoken[1]?.onend?.());
    expect(speech.texts()).toEqual(["Step 1 of 3.", "Whisk the flour and milk.", "Timer’s up"]);
  });
});
