import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it, vi } from "vitest";

import { askAnswer } from "@shared/lib/askPinch";
import type { AskResult } from "@shared/lib/supabase/askRecipe";

import { AskQuestions } from "@/components/ask/AskQuestions";
import i18n from "@/lib/i18n";

const wrap = (ui: React.ReactNode) => render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>);

const QUESTIONS = [
  { question: "Meat or dairy?", options: ["Meat", "Dairy"] },
  { question: "Quick or slow?", options: ["Quick", "Slow"] },
];

describe("askAnswer", () => {
  const base = { platform: "unknown" } as const;
  it("sorts what ask-recipe answered", () => {
    expect(askAnswer({ ...base, status: "needs_clarification", questions: QUESTIONS })).toEqual({ phase: "questions", questions: QUESTIONS });
    expect(askAnswer({ ...base, status: "failed", code: "ask_refused", reason: "cannabis" })).toEqual({
      phase: "stopped",
      stop: { kind: "refused", reason: "cannabis" },
    });
    expect(askAnswer({ ...base, status: "failed", code: "ask_is_import" })).toEqual({ phase: "stopped", stop: { kind: "pasted" } });
    expect(askAnswer({ ...base, status: "failed", code: "insufficient_credits" })).toEqual({ phase: "stopped", stop: { kind: "credits" } });
    expect(askAnswer({ ...base, status: "failed", code: "daily_limit" })).toEqual({ phase: "stopped", stop: { kind: "daily" } });
    expect(askAnswer({ ...base, status: "failed", code: "no_recipe" })).toEqual({ phase: "stopped", stop: { kind: "failed" } });
    // The answer never came, so "nothing was charged" would be a guess.
    for (const code of ["no_response", "compensation_pending", "metering_error"]) {
      expect(askAnswer({ ...base, status: "failed", code })).toEqual({ phase: "stopped", stop: { kind: "unsure" } });
    }
  });

  it("opens a whole recipe", () => {
    const recipe = { title: "Shakshuka", ingredients: [{ name: "eggs" }], instructions: [{ step: 1, text: "Cook." }], extraction_status: "full", extraction_source: "invented", inspired_by: [] };
    expect(askAnswer({ ...base, status: "full", recipe } as unknown as AskResult)).toBe("recipe");
  });
});

describe("AskQuestions", () => {
  afterEach(() => vi.clearAllMocks());

  it("asks one question at a time and sends the answers after the last", () => {
    const onDone = vi.fn();
    wrap(<AskQuestions questions={QUESTIONS} skipLabel="Surprise me" onDone={onDone} />);
    expect(screen.getByText("Question 1 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Meat" }));
    expect(screen.getByText("Quick or slow?")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Slow" }));
    expect(onDone).toHaveBeenCalledWith([
      { question: "Meat or dairy?", answer: "Meat", other: false },
      { question: "Quick or slow?", answer: "Slow", other: false },
    ], false);
  });

  it("goes back, skips one, and sends what was typed under Other with Enter", () => {
    const onDone = vi.fn();
    wrap(<AskQuestions questions={QUESTIONS} skipLabel="Surprise me" onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText("Quick or slow?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Meat or dairy?")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Other…" }));
    const input = screen.getByRole("textbox", { name: "Type your own" });
    fireEvent.change(input, { target: { value: "Fish" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    fireEvent.click(screen.getByRole("radio", { name: "Quick" }));
    expect(onDone).toHaveBeenCalledWith([
      { question: "Meat or dairy?", answer: "Fish", other: true },
      { question: "Quick or slow?", answer: "Quick", other: false },
    ], false);
  });

  it("Surprise me keeps the answers given before it", () => {
    const onDone = vi.fn();
    wrap(<AskQuestions questions={QUESTIONS} skipLabel="Surprise me" onDone={onDone} />);
    fireEvent.click(screen.getByRole("radio", { name: "Dairy" }));
    fireEvent.click(screen.getByRole("button", { name: "Surprise me" }));
    expect(onDone).toHaveBeenCalledWith([{ question: "Meat or dairy?", answer: "Dairy", other: false }], true);
  });

  it("Surprise me on the first question sends no answers", () => {
    const onDone = vi.fn();
    wrap(<AskQuestions questions={QUESTIONS} skipLabel="Surprise me" onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Surprise me" }));
    expect(onDone).toHaveBeenCalledWith([], true);
  });
});
