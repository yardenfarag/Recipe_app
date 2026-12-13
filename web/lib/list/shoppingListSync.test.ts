import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ShoppingListItem } from "@shared/types/shoppingList";

const remote = vi.hoisted(() => ({
  fetchShoppingList: vi.fn(),
  insertShoppingListItems: vi.fn(async (_user: string, items: ShoppingListItem[]) => items),
  syncMergedShoppingList: vi.fn(async (_user: string, _previous: ShoppingListItem[], next: ShoppingListItem[]) => next),
}));
vi.mock("@shared/lib/supabase/shoppingList", () => remote);

import { forgetPerUser } from "@shared/lib/perUser";

import { addToShoppingList, shoppingListFor } from "@/lib/list/shoppingListSync";

const line = (id: string, name: string, quantity: number | null = null, unit: string | null = null): ShoppingListItem => ({
  id,
  name,
  quantity,
  unit,
  checked: false,
  created_at: "2026-11-01T00:00:00.000Z",
  updated_at: "2026-11-01T00:00:00.000Z",
});

beforeEach(() => {
  forgetPerUser();
  vi.clearAllMocks();
});

describe("addToShoppingList", () => {
  it("append: keeps a repeated name as its own line and reports it", async () => {
    remote.fetchShoppingList.mockResolvedValue([line("a", "Milk", 1, "l")]);
    const result = await addToShoppingList("u1", [{ name: "milk", quantity: 1, unit: "l" }], "append");
    expect(shoppingListFor("u1").get()).toHaveLength(2);
    expect(result.alreadyOnList).toEqual(["Milk"]);
    expect(result.addedCount).toBe(1);
  });

  it("merge: stacks the same name and unit onto one line, and sends only that line", async () => {
    remote.fetchShoppingList.mockResolvedValue([line("a", "milk", 1, "l"), line("b", "eggs")]);
    const result = await addToShoppingList("u1", [{ name: "Milk", quantity: 0.5, unit: "l", sourceRecipeId: "r1" }], "merge");
    expect(result).toMatchObject({ addedCount: 0, mergedCount: 1 });
    const [, previous, changed] = remote.syncMergedShoppingList.mock.calls[0];
    expect(previous.map((item) => item.id)).toEqual(["a"]);
    expect(changed.map((item) => [item.id, item.quantity])).toEqual([["a", 1.5]]);
  });
});
