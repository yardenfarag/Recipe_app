import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it, vi } from "vitest";

import { askAnswer, type AskState } from "@shared/lib/askPinch";
import type { AskResult } from "@shared/lib/supabase/askRecipe";

import { AskChat } from "@/components/ask/AskChat";
import type { useAsk } from "@/lib/ask/useAsk";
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

/** A conversation at this point, with every way on as a spy. */
function chat(state: AskState, more: Partial<ReturnType<typeof useAsk>> = {}, props: { inSheet?: boolean } = {}) {
  const flow = {
    state,
    turn: state.phase === "idle" ? null : { id: 1, ask: "something for Friday", typed: "something for Friday", answers: [], surprised: false },
    past: [],
    start: vi.fn(),
    answer: vi.fn(),
    importLink: vi.fn(),
    importText: vi.fn(),
    importLong: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
    ...more,
  } satisfies ReturnType<typeof useAsk>;
  wrap(<AskChat flow={flow} {...props} />);
  return flow;
}
const box = () => screen.getByRole("textbox", { name: "Message to Pinch" });
const say = (words: string) => {
  fireEvent.change(box(), { target: { value: words } });
  fireEvent.keyDown(box(), { key: "Enter" });
};
const tap = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("AskChat", () => {
  afterEach(() => vi.clearAllMocks());

  it("greets the cook; an example only fills the box, since a recipe costs a credit", () => {
    const flow = chat({ phase: "idle" });
    expect(screen.getByRole("heading", { name: "What do you feel like cooking?" })).toBeTruthy();
    expect(screen.getByText("Each recipe costs 1 credit. Questions are free.")).toBeTruthy();
    tap("Something quick with chicken");
    expect((box() as HTMLTextAreaElement).value).toBe("Something quick with chicken");
    expect(flow.start).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(flow.start).toHaveBeenCalledWith("Something quick with chicken");
    expect((box() as HTMLTextAreaElement).value).toBe("");
  });

  it("asks one question at a time, keeps the answers in view, and sends them after the last", () => {
    const flow = chat({ phase: "questions", questions: QUESTIONS });
    expect(screen.getByText("something for Friday")).toBeTruthy();
    expect(screen.getByText("Question 1 of 2")).toBeTruthy();
    tap("Meat");
    expect(screen.getByText("Meat or dairy?")).toBeTruthy();
    expect(screen.getByText("Meat")).toBeTruthy();
    tap("Slow");
    expect(flow.answer).toHaveBeenCalledWith([
      { question: "Meat or dairy?", answer: "Meat", other: false },
      { question: "Quick or slow?", answer: "Slow", other: false },
    ], { skipped: false, surprised: false });
  });

  it("what is typed while Pinch asks answers the question; Back and Skip work", () => {
    const flow = chat({ phase: "questions", questions: QUESTIONS });
    tap("Skip");
    expect(screen.getByText("Quick or slow?")).toBeTruthy();
    tap("Back");
    say("Fish");
    tap("Quick");
    expect(flow.start).not.toHaveBeenCalled();
    expect(flow.answer).toHaveBeenCalledWith([
      { question: "Meat or dairy?", answer: "Fish", other: true },
      { question: "Quick or slow?", answer: "Quick", other: false },
    ], { skipped: false, surprised: false });
  });

  it("a skipped question is told to the server: it may have been about an allergy", () => {
    const flow = chat({ phase: "questions", questions: QUESTIONS });
    tap("Skip");
    tap("Quick");
    expect(flow.answer).toHaveBeenCalledWith([{ question: "Quick or slow?", answer: "Quick", other: false }], { skipped: true, surprised: false });
  });

  it("Edit gives back all of a pasted recipe, not the part an ask keeps", () => {
    const typed = "y".repeat(900);
    chat({ phase: "stopped", stop: { kind: "failed" } }, { turn: { id: 1, ask: typed.slice(0, 500), typed, answers: [], surprised: false } });
    tap("Edit");
    expect((box() as HTMLTextAreaElement).value).toBe(typed);
  });

  it("Surprise me keeps the answers given before it", () => {
    const flow = chat({ phase: "questions", questions: QUESTIONS });
    tap("Dairy");
    tap("Surprise me");
    expect(flow.answer).toHaveBeenCalledWith([{ question: "Meat or dairy?", answer: "Dairy", other: false }], { skipped: true, surprised: true });
  });

  it("an answer longer than the server takes is not sent cut short", () => {
    const flow = chat({ phase: "questions", questions: [QUESTIONS[0]] });
    say("x".repeat(61));
    expect(flow.answer).not.toHaveBeenCalled();
    expect(screen.getByText("That's too long. Use up to 60 characters.")).toBeTruthy();
  });

  it("says what it is doing, only as far as it got, and takes no new message meanwhile", () => {
    const flow = chat({ phase: "working", step: "search", importing: false });
    expect(screen.getByText("Reading your message")).toBeTruthy();
    expect(screen.getByText("Looking at popular recipes on the web")).toBeTruthy();
    expect(screen.queryByText("Writing your recipe")).toBeNull();
    say("another one");
    expect(flow.start).not.toHaveBeenCalled();
  });

  it("a refusal can be edited and sent again, and earlier ones stay without their buttons", () => {
    const flow = chat(
      { phase: "stopped", stop: { kind: "refused", reason: "not_food" } },
      { past: [{ id: 0, ask: "soup", typed: "soup", answers: [], surprised: true, stop: { kind: "failed" } }] },
    );
    expect(screen.getByText("soup")).toBeTruthy();
    expect(screen.getByText("Surprise me")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    tap("Edit");
    expect((box() as HTMLTextAreaElement).value).toBe("something for Friday");
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(flow.start).toHaveBeenCalledWith("something for Friday");
  });

  it("offers to import text that is too long to be a request", () => {
    const flow = chat({ phase: "idle" });
    fireEvent.change(box(), { target: { value: "y".repeat(501) } });
    tap("Import the recipe");
    expect(flow.importLong).toHaveBeenCalledWith("y".repeat(501));
  });

  it("in the Library's sheet there is no greeting: it opens on what was asked", () => {
    chat({ phase: "working", step: "read", importing: false }, {}, { inSheet: true });
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("something for Friday")).toBeTruthy();
  });
});
