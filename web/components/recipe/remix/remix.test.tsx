import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetRemixJobsForTests, startRemixJob } from "@shared/lib/remixJobs";
import type { RemixTake, TransformRecipeResult } from "@shared/lib/supabase/transformRecipe";
import { hideToast, subscribeToast, type ToastMessage } from "@shared/lib/toast";

import { RemixTakes } from "@/components/recipe/remix/RemixTakes";
import { useRemixDoneNotice } from "@/components/recipe/remix/useRemixDoneNotice";
import i18n from "@/lib/i18n";

const take = (patch: Partial<RemixTake> = {}): RemixTake => ({
  id: "t1",
  name: "Crispy tofu",
  summary: "Tofu instead of chicken, baked until crisp.",
  key_swaps: [],
  recipe: { servings: 2, summary: "", ingredients: [], instructions: [] },
  ...patch,
});

const wrapper = ({ children }: { children: ReactNode }) => <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;

beforeEach(async () => {
  await i18n.changeLanguage("en");
  resetRemixJobsForTests();
});

describe("RemixTakes", () => {
  it("shows each take's name, summary and at most four key swaps, and opens the one chosen", () => {
    const swaps = ["a", "b", "c", "d", "e"].map((letter) => ({ old: `old ${letter}`, new: `new ${letter}` }));
    const onOpen = vi.fn();
    const tofu = take({ key_swaps: swaps });
    render(<RemixTakes takes={[tofu, take({ id: "t2", name: "Seitan tenders" })]} direction="ltr" reveal={false} onOpen={onOpen} />, { wrapper });
    expect(screen.getByRole("heading", { name: "Pick your take" })).toBeDefined();
    const tile = screen.getByRole("button", { name: /Crispy tofu/ });
    expect(tile.textContent).toContain("Key swaps");
    expect(tile.textContent).toContain("new a instead of old a");
    expect(tile.textContent).toContain("new d instead of old d");
    expect(tile.textContent).not.toContain("new e");
    fireEvent.click(tile);
    expect(onOpen).toHaveBeenCalledWith(tofu);
  });

  it("shows only the summary for a take without a name (a server from before PIN-204)", () => {
    render(<RemixTakes takes={[take({ name: "" })]} direction="ltr" reveal={false} onOpen={vi.fn()} />, { wrapper });
    const tile = screen.getByRole("button", { name: /Tofu instead of chicken/ });
    expect(tile.textContent).not.toContain("Crispy tofu");
    expect(tile.textContent).not.toContain("Key swaps");
  });

  it("builds the tiles in one after another with the Snap reveal, only when asked", () => {
    const takes = [take(), take({ id: "t2" }), take({ id: "t3" })];
    const { container, rerender } = render(<RemixTakes takes={takes} direction="ltr" reveal onOpen={vi.fn()} />, { wrapper });
    expect(container.querySelector("ul")?.getAttribute("data-snap-reveal")).toBe("playing");
    const delays = Array.from(container.querySelectorAll<HTMLElement>("li[data-reveal]")).map((li) => li.style.getPropertyValue("--reveal-at"));
    expect(delays).toEqual(["0ms", "140ms", "280ms"]);
    rerender(<RemixTakes takes={takes} direction="ltr" reveal={false} onOpen={vi.fn()} />);
    expect(container.querySelector("[data-snap-reveal]")).toBeNull();
    expect(container.querySelector("[data-reveal]")).toBeNull();
  });
});

describe("useRemixDoneNotice", () => {
  let toasts: (ToastMessage | null)[] = [];
  let unsubscribe = () => undefined as void;
  beforeEach(() => {
    toasts = [];
    unsubscribe = subscribeToast((toast) => toasts.push(toast));
  });
  afterEach(() => {
    unsubscribe();
    hideToast();
  });
  const lastToast = () => toasts.filter(Boolean).at(-1);

  /** Starts r1's remix and returns a way to answer it. */
  function startJob() {
    let answer: (result: TransformRecipeResult) => void = () => undefined;
    act(() => {
      void startRemixJob("r1", { variant: "vegan" }, () => new Promise((resolve) => (answer = resolve)));
    });
    return (result: TransformRecipeResult) => act(async () => answer(result));
  }

  it("says the remix is ready when it finishes with the sheet closed, with a See it that opens it", async () => {
    const onOpen = vi.fn();
    renderHook(() => useRemixDoneNotice("r1", false, vi.fn(), onOpen), { wrapper });
    const answer = startJob();
    await answer({ status: "ok", recipe: { servings: 2, summary: "Vegan.", ingredients: [], instructions: [] } });
    expect(lastToast()).toMatchObject({ text: "Your remix is ready", icon: "success", action: { label: "See it" } });
    lastToast()?.action?.onPress();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("stays quiet while the sheet is open: the cook is looking at it", async () => {
    renderHook(() => useRemixDoneNotice("r1", true, vi.fn(), vi.fn()), { wrapper });
    const answer = startJob();
    await answer({ status: "ok", recipe: { servings: 2, summary: "Vegan.", ingredients: [], instructions: [] } });
    expect(lastToast()).toBeUndefined();
  });

  it("says why when it failed with the sheet closed, and opens the credits for credits", async () => {
    const onOutOfCredits = vi.fn();
    renderHook(() => useRemixDoneNotice("r1", false, onOutOfCredits, vi.fn()), { wrapper });
    await startJob()({ status: "failed", code: "client_timeout" });
    expect(lastToast()).toMatchObject({ text: i18n.t("recipe.remixTimedOut"), icon: "error" });

    await startJob()({ status: "failed", code: "insufficient_credits", tokens_required: 3 });
    expect(onOutOfCredits).toHaveBeenCalledWith(3);
  });
});
