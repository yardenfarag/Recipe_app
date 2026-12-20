import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AskResult } from "@shared/lib/supabase/askRecipe";
import { hideToast, subscribeToast, type ToastMessage } from "@shared/lib/toast";

import { useAsk } from "@/lib/ask/useAsk";
import i18n from "@/lib/i18n";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  ask: vi.fn(),
  importText: vi.fn(),
  save: vi.fn(),
  hand: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/components/LanguageProvider", () => ({ useLanguage: () => ({ language: "en" }) }));
vi.mock("@/lib/credits/balance", () => ({ useCreditBalance: () => ({ quota: { totalCredits: 3 } }) }));
vi.mock("@/lib/admin/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: true }) }));
vi.mock("@/lib/analytics", () => ({ captureRecipeExtracted: vi.fn() }));
vi.mock("@/lib/snap/handoff", () => ({ handToSnap: mocks.hand }));
vi.mock("@/lib/snap/autoSave", () => ({ autoSaveRecipe: mocks.save }));
vi.mock("@/lib/snap/draft", () => ({ clearSnapDraft: vi.fn(), setSnapDraft: vi.fn() }));
vi.mock("@/lib/snap/requestIds", () => ({ acknowledgeRequest: vi.fn(), webExtractionContext: {} }));
vi.mock("@shared/lib/supabase/askRecipe", () => ({ askRecipe: mocks.ask, askRequestKey: (ask: string) => ask }));
vi.mock("@shared/lib/supabase/extractRecipe", async (original) => ({ ...(await original<object>()), extractRecipeFromText: mocks.importText }));

const wrapper = ({ children }: { children: ReactNode }) => <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;

const RECIPE = {
  status: "full",
  platform: "unknown",
  recipe: { title: "Shakshuka", ingredients: [{ name: "eggs" }], instructions: [{ step: 1, text: "Cook." }], extraction_status: "full", extraction_source: "invented", inspired_by: [] },
} as unknown as AskResult;
const QUESTIONS = { status: "needs_clarification", platform: "unknown", questions: [{ question: "Meat or dairy?", options: ["Meat", "Dairy"] }] } as AskResult;
const LOST = { status: "failed", platform: "unknown", code: "no_response" } as AskResult;
const ANSWERS = [{ question: "Meat or dairy?", answer: "Dairy", other: false }];

/** The next answer waits until the test gives it. */
function pending() {
  let give: (result: AskResult) => void = () => undefined;
  mocks.ask.mockImplementationOnce(() => new Promise<AskResult>((resolve) => (give = resolve)));
  return (result: AskResult) => act(async () => give(result));
}

describe("useAsk", () => {
  let toasts: ToastMessage[] = [];
  let unsubscribe = () => undefined as void;
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    mocks.save.mockResolvedValue("r1");
    toasts = [];
    unsubscribe = subscribeToast((toast) => {
      if (toast) toasts.push(toast);
    });
  });
  afterEach(() => {
    unsubscribe();
    hideToast();
    vi.resetAllMocks();
  });

  it("opens the recipe when the cook waited for it", async () => {
    const answer = pending();
    const { result } = renderHook(() => useAsk(), { wrapper });
    act(() => result.current.start("shakshuka"));
    await answer(RECIPE);
    expect(mocks.push).toHaveBeenCalledWith("/recipe/r1?justSaved=1");
    expect(toasts).toEqual([]);
  });

  it("never replaces the page a cook went to meanwhile: the recipe is saved and a toast offers it", async () => {
    const answer = pending();
    const { result, unmount } = renderHook(() => useAsk(), { wrapper });
    act(() => result.current.start("shakshuka"));
    unmount();
    await answer(RECIPE);
    expect(mocks.save).toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(toasts.at(-1)).toMatchObject({ text: "Your recipe is ready: Shakshuka", action: { label: "Open it" } });
    toasts.at(-1)?.action?.onPress();
    expect(mocks.push).toHaveBeenCalledWith("/recipe/r1?justSaved=1");
  });

  it("says so in a toast when it failed after the cook left", async () => {
    const answer = pending();
    const { result, unmount } = renderHook(() => useAsk(), { wrapper });
    act(() => result.current.start("shakshuka"));
    unmount();
    await answer(LOST);
    expect(toasts.at(-1)).toMatchObject({ icon: "error", text: "Couldn't get your recipe back. Try again: you won't pay twice for the same recipe." });
  });

  it("tells a cook who left that Pinch has a question, and asks it again in Snap", async () => {
    const answer = pending();
    const { result, unmount } = renderHook(() => useAsk(), { wrapper });
    act(() => result.current.start("something with chicken"));
    unmount();
    await answer(QUESTIONS);
    expect(toasts.at(-1)).toMatchObject({ text: "Pinch has a question about your recipe.", action: { label: "Answer" } });
    toasts.at(-1)?.action?.onPress();
    expect(mocks.hand).toHaveBeenCalledWith({ ask: "something with chicken" });
    expect(mocks.push).toHaveBeenCalledWith("/add");
  });

  it("a closed sheet is not looked at: its question is told in a toast and kept, its recipe is offered", async () => {
    const reopen = vi.fn();
    const done = vi.fn();
    const { result, rerender } = renderHook(({ looking }) => useAsk({ looking, reopen, done }), { wrapper, initialProps: { looking: true } });
    const question = pending();
    act(() => result.current.start("something with chicken"));
    rerender({ looking: false });
    await question(QUESTIONS);
    toasts.at(-1)?.action?.onPress();
    expect(reopen).toHaveBeenCalledWith(true);
    expect(mocks.hand).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({ phase: "questions" });

    const recipe = pending();
    act(() => result.current.answer(ANSWERS, { skipped: false, surprised: false }));
    await recipe(RECIPE);
    expect(mocks.push).not.toHaveBeenCalled();
    expect(toasts.at(-1)).toMatchObject({ action: { label: "Open it" } });
    // The sheet is closed for good, and empty next time.
    expect(done).toHaveBeenCalled();
    expect([result.current.state, result.current.turn]).toEqual([{ phase: "idle" }, null]);
  });

  it("tries again with the answers already given, and forgets them for a new ask", async () => {
    mocks.ask.mockResolvedValueOnce(QUESTIONS).mockResolvedValueOnce(LOST).mockResolvedValue(QUESTIONS);
    const { result } = renderHook(() => useAsk(), { wrapper });
    await act(async () => result.current.start("dinner"));
    await act(async () => result.current.answer(ANSWERS, { skipped: true, surprised: true }));
    expect(result.current.state).toEqual({ phase: "stopped", stop: { kind: "unsure" } });
    await act(async () => result.current.retry());
    expect(mocks.ask.mock.calls.map((call) => call[3])).toEqual([undefined, { answers: ANSWERS, skipped: true }, { answers: ANSWERS, skipped: true }]);
    await act(async () => result.current.start("lunch"));
    expect(mocks.ask.mock.calls.at(-1)?.slice(1)).toEqual(["lunch", "en", undefined]);
  });

  it("keeps an ask that ended without a recipe in the conversation, with its answers, until it is closed", async () => {
    mocks.ask.mockResolvedValueOnce(QUESTIONS).mockResolvedValueOnce(LOST).mockResolvedValue(LOST);
    const { result } = renderHook(() => useAsk(), { wrapper });
    await act(async () => result.current.start("dinner"));
    await act(async () => result.current.answer(ANSWERS, { skipped: true, surprised: true }));
    await act(async () => result.current.start("lunch"));
    expect(result.current.past).toEqual([{ id: 1, ask: "dinner", typed: "dinner", answers: ANSWERS, surprised: true, stop: { kind: "unsure" } }]);
    expect(result.current.turn).toEqual({ id: 2, ask: "lunch", typed: "lunch", answers: [], surprised: false });
    act(() => result.current.reset());
    expect([result.current.turn, result.current.past]).toEqual([null, []]);
  });

  it("runs one ask at a time: a second one leaves the first alone", async () => {
    const answer = pending();
    const { result } = renderHook(() => useAsk(), { wrapper });
    act(() => result.current.start("shakshuka"));
    act(() => result.current.start("www.example.com/soup"));
    expect(result.current.state.phase).toBe("working");
    expect(result.current.turn?.ask).toBe("shakshuka");
    await answer(RECIPE);
    expect(mocks.ask).toHaveBeenCalledTimes(1);
  });

  it("tries a failed import again as an import, and never stays on the wait", async () => {
    mocks.importText.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ status: "failed", platform: "text", code: "no_recipe" });
    const { result } = renderHook(() => useAsk(), { wrapper });
    await act(async () => result.current.importLong("a very long recipe"));
    expect(result.current.state).toEqual({ phase: "stopped", stop: { kind: "unsure" } });
    await act(async () => result.current.retry());
    expect(result.current.state).toEqual({ phase: "stopped", stop: { kind: "failed" } });
    expect(mocks.ask).not.toHaveBeenCalled();
  });
});
