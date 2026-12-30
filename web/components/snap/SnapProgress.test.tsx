import { act, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SnapProgress, TICK_MS } from "@/components/snap/SnapProgress";
import i18n from "@/lib/i18n";
import type { ImportProgress } from "@shared/lib/supabase/extractRecipe";
import type { SnapJob } from "@/lib/snap/useSnap";

const tiktok: SnapJob = { intent: "extract", source: { type: "url", url: "https://www.tiktok.com/@cook/video/7312345678901234567" } };

const guess: SnapJob = { ...tiktok, intent: "invent" };

const wrap = (job: SnapJob, finished = false) =>
  render(
    <I18nextProvider i18n={i18n}>
      <SnapProgress job={job} finished={finished} />
    </I18nextProvider>,
  );

/** Moves the clock on and lets the interval run. */
const wait = (seconds: number) =>
  act(() => {
    vi.advanceTimersByTime(seconds * 1000 + TICK_MS);
  });

describe("SnapProgress", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    await i18n.changeLanguage("en");
  });
  afterEach(() => vi.useRealTimers());

  it("starts with the reading step and a countdown", () => {
    wrap(tiktok);
    expect(screen.getByRole("status").textContent).toBe("Reading the post");
    expect(screen.getByText("About 25 seconds left")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
  });

  it("counts down, and moves the lines of a guess on without looping", () => {
    wrap(guess);
    expect(screen.getByRole("status").textContent).toBe("Reading the video…");
    wait(8);
    expect(screen.getByRole("status").textContent).not.toBe("Reading the video…");
    wait(20);
    expect(screen.getByText("Taking longer than usual…")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Writing the recipe…");
    expect(Number(screen.getByRole("progressbar").getAttribute("aria-valuenow"))).toBeLessThan(100);
  });

  it("fills the ring and drops the countdown once the recipe is in", () => {
    wrap(tiktok, true);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
    expect(screen.queryByText(/seconds left/)).toBeNull();
  });

  it("reads a photo with its own line", () => {
    wrap({ intent: "extract", source: { type: "photo", base64: "AAAA", mimeType: "image/jpeg" } });
    expect(screen.getByRole("status").textContent).toBe("Reading the photo");
  });

  it("follows the stages the import reports, and shows the recipe while the last checks run", () => {
    const screenFor = (progress: ImportProgress) => (
      <I18nextProvider i18n={i18n}>
        <SnapProgress job={tiktok} progress={progress} />
      </I18nextProvider>
    );
    const { container, rerender } = render(screenFor({ stage: "reading", draft: null }));
    const steps = () => [...container.querySelectorAll("li[data-state]")].map((step) => step.getAttribute("data-state"));
    expect(steps()).toEqual(["now", "next", "next"]);
    wait(30);
    // Still reading after 30 seconds: the ring waits in that stage instead of running ahead, and nothing is ticked.
    expect(Number(screen.getByRole("progressbar").getAttribute("aria-valuenow"))).toBeLessThanOrEqual(20);
    expect(steps()).toEqual(["now", "next", "next"]);
    rerender(screenFor({ stage: "checking", draft: null }));
    expect(screen.getByRole("status").textContent).toBe("Reading the post");
    rerender(screenFor({ stage: "writing", draft: null }));
    expect(steps()).toEqual(["done", "now", "next"]);
    expect(screen.getByRole("status").textContent).toBe("Writing the recipe");
    rerender(screenFor({ stage: "finishing", draft: { title: "Leek soup", ingredients: ["leek", "potato"] } }));
    expect(steps()).toEqual(["done", "done", "now"]);
    expect(screen.getByRole("status").textContent).toBe("Adding the finishing touches");
    expect(screen.getByText("A few seconds left")).toBeTruthy();
    expect(screen.getByText("Leek soup")).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["leek", "potato"]);
    expect(Number(screen.getByRole("progressbar").getAttribute("aria-valuenow"))).toBeGreaterThanOrEqual(85);
  });

  it("translates on the same wait: a fourth step, its two languages and its own countdown (PIN-252)", () => {
    const screenFor = (progress: ImportProgress, finished = false) => (
      <I18nextProvider i18n={i18n}>
        <SnapProgress job={tiktok} progress={progress} finished={finished} />
      </I18nextProvider>
    );
    const draft = { title: "Leek soup", ingredients: ["leek"] };
    const translation = { from: "en", to: "he" };
    const { container, rerender } = render(screenFor({ stage: "writing", draft: null }));
    const steps = () => [...container.querySelectorAll("li[data-state]")].map((step) => step.getAttribute("data-state"));
    const ring = () => Number(screen.getByRole("progressbar").getAttribute("aria-valuenow"));
    expect(screen.queryByText("Translating the recipe")).toBeNull();
    wait(4);

    rerender(screenFor({ stage: "finishing", draft, translation }));
    expect(steps()).toEqual(["done", "done", "now", "next"]);
    expect(screen.getByTestId("snap-translation").textContent).toBe("EnglishHebrew");
    expect(screen.getByText("About 15 seconds left")).toBeTruthy();
    wait(30);
    // The finishing touches leave the last part of the ring to the translation.
    expect(ring()).toBeLessThanOrEqual(90);

    const before = ring();
    rerender(screenFor({ stage: "translating", draft, translation }));
    expect(steps()).toEqual(["done", "done", "done", "now"]);
    expect(screen.getByRole("status").textContent).toBe("Translating the recipe");
    wait(5);
    expect(ring()).toBeGreaterThan(before);
    expect(ring()).toBeLessThan(100);

    rerender(screenFor({ stage: "translating", draft, translation }, true));
    expect(steps()).toEqual(["done", "done", "done", "done"]);
    expect(ring()).toBe(100);
  });
});
