import { fireEvent, render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

import type { AskStats } from "@shared/lib/adminAsk";

import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

import { AskStatsPage } from "./AskStatsPage";

const STATS: AskStats = {
  since: "2026-12-14T00:00:00Z", asks: 12, people: 4, recipes: 9, cost_usd: 0.31,
  refused: 1, imports: 0, no_credits: 0, daily_limit: 0, failed: 1,
  questions_asked: 3, questions_followed: 2, recipes_skipped: 1,
  plain: 5, reused: 2, written_cost_usd: 0.04, reused_cost_usd: 0, written_ms: 39_000, reused_ms: 1_700, kept: 3,
  dishes: [{ label: "shakshuka", count: 4, reused: 2 }, { label: "פסטה", count: 1, reused: 0 }],
  dishes_hidden: 2, cuisines: [], languages: [{ label: "he", count: 12 }], servings: [{ label: null, count: 9 }],
  eaters: [{ label: "people", count: 9 }], refusals: [{ label: "harmful", count: 1 }],
  days: [{ date: "2026-12-19", recipes: 0 }, { date: "2026-12-20", recipes: 9 }],
};

const page = (load: () => Promise<AskStats>) =>
  render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <AskStatsPage load={load} />
      </TooltipProvider>
    </I18nextProvider>,
  );

const card = (name: string) => within(screen.getByRole("heading", { name }).closest("section")!);

describe("the Ask Pinch statistics page", () => {
  it("shows the dishes, how asks end and what giving recipes again saved", async () => {
    page(async () => STATS);
    expect(await screen.findByRole("group", { name: "Asks: 12" })).toBeDefined();
    expect(card("Most asked dishes").getByText("shakshuka")).toBeDefined();
    expect(card("Most asked dishes").getByText("2 given again")).toBeDefined();
    expect(card("Most asked dishes").getByText(/^2 recipes without a name/)).toBeDefined();
    expect(card("How asks end").getByText("Left at the questions")).toBeDefined();
    expect(card("Recipes given again").getByText("$0.080")).toBeDefined();
    expect(card("Recipes given again").getByText("1.7 s when given again")).toBeDefined();
    expect(card("Why asks were refused").getByText("Harmful")).toBeDefined();
  });

  it("leaves admins out until told to count them, and asks again for another range", async () => {
    const load = vi.fn(async () => STATS);
    page(load);
    await screen.findByRole("group", { name: "Asks: 12" });
    expect(load).toHaveBeenLastCalledWith(30, false);
    const admins = screen.getByRole("checkbox", { name: "Include admin accounts" }) as HTMLInputElement;
    expect(admins.checked).toBe(false);
    fireEvent.click(admins);
    expect(load).toHaveBeenLastCalledWith(30, true);
    fireEvent.click(screen.getByRole("button", { name: "7 days" }));
    expect(load).toHaveBeenLastCalledWith(7, true);
    await screen.findByRole("group", { name: "Asks: 12" });
  });

  it("says why it could not load", async () => {
    page(async () => {
      throw new Error("admin_only");
    });
    expect((await screen.findByRole("alert")).textContent).toContain("admin_only");
  });
});
