import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ShoppingListItem } from "@shared/types/shoppingList";

const remote = vi.hoisted(() => ({
  fetchShoppingList: vi.fn(),
  insertShoppingListItems: vi.fn(async (_user: string, items: ShoppingListItem[]) => items),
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
  it("adds to the list as it is on the server now, sends only what is new, and says what it joined", async () => {
    remote.fetchShoppingList.mockResolvedValue([line("a", "milk", 1, "l"), line("b", "eggs")]);
    const result = await addToShoppingList("u1", [
      { name: "Milk", quantity: 0.5, unit: "l", sourceRecipeId: "r1" },
      { name: "flour", quantity: 200, unit: "g", sourceRecipeId: "r1" },
    ]);
    expect(result).toEqual({ joined: [{ name: "milk", rest: ["a"] }], separate: [], addedCount: 1, mergedCount: 1 });
    expect(remote.insertShoppingListItems.mock.calls[0][1].map((item) => item.name)).toEqual(["Milk", "flour"]);
    expect(shoppingListFor("u1").get()).toHaveLength(4);
  });
});
