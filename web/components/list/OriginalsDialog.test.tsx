import { fireEvent, render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

import { shoppingLines } from "@shared/lib/shopping/lines";
import { recipeNames } from "@shared/lib/shopping/recipeNames";
import type { ShoppingListItem } from "@shared/types/shoppingList";

import { OriginalsDialog } from "@/components/list/OriginalsDialog";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

const row = (id: string, name: string, more: Partial<ShoppingListItem> = {}): ShoppingListItem => ({
  id,
  name,
  quantity: 1,
  unit: "tsp",
  checked: false,
  created_at: `2026-11-01T00:00:0${id}.000Z`,
  updated_at: "2026-11-01T00:00:00.000Z",
  ...more,
});
const names = recipeNames([{ id: "soup", title: "Lentil soup", ingredients: [{ name: "Salt, for taste", quantity: 1, unit: "tsp" }] }], "en");

function open(items: ShoppingListItem[]) {
  const [line] = shoppingLines(items, { language: "en", names });
  const props = { onClose: vi.fn(), onKeepSeparate: vi.fn() };
  render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <OriginalsDialog line={line} names={names} household={null} language="en" {...props} />
      </TooltipProvider>
    </I18nextProvider>,
  );
  return { line, ...props };
}

describe("OriginalsDialog", () => {
  it("shows each line as it was written and where it came from, and can take them apart", () => {
    const { line, onKeepSeparate, onClose } = open([
      row("1", "Salt, for taste", { sourceRecipeIds: ["soup"] }),
      row("2", "fine sea salt", { sourceRecipeIds: ["someone-elses"], quantity: 2 }),
      row("3", "salt", { quantity: null, unit: null }),
    ]);
    const dialog = screen.getByRole("dialog", { name: "fine sea salt" });
    expect(within(dialog).getByText("From 2 recipes")).toBeDefined();
    expect(within(dialog).getAllByRole("listitem").map((item) => [...item.querySelectorAll("bdi, span[dir]")].map((part) => part.textContent))).toEqual([
      ["Salt, for taste", "Lentil soup", "1 tsp"],
      ["fine sea salt", "A recipe", "2 tsp"],
      ["salt", "Added by hand"],
    ]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep separate" }));
    expect(onClose).toHaveBeenCalled();
    expect(onKeepSeparate).toHaveBeenCalledWith(line);
  });

  it("has nothing to take apart on a line of one", () => {
    open([row("1", "Salt, for taste", { sourceRecipeIds: ["soup"] })]);
    expect(screen.getByRole("dialog", { name: "Salt" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Keep separate" })).toBeNull();
  });
});
