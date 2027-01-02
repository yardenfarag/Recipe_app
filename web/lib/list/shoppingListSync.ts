import { perUser } from "@shared/lib/perUser";
import type { AddedToLines, LineOptions } from "@shared/lib/shopping/lines";
import { createShoppingListStore } from "@shared/lib/shoppingListStore";
import type { ShoppingListIncomingItem } from "@shared/types/shoppingList";

/** The signed-in person's list, one copy for every screen. Changes show at once (PIN-199). */
export const shoppingListFor = perUser((userId) => createShoppingListStore({ userId }));

export type AddToListResult = Pick<AddedToLines, "joined" | "separate"> & {
  /** Lines that are new. */
  addedCount: number;
  /** Ingredients that went onto a line there was. */
  mergedCount: number;
};

/**
 * Adds ingredients from somewhere the list isn't on screen (a recipe, the plan), and waits until they are saved.
 * Reads the list fresh first, so lines added on the phone a moment ago are combined with, not lost.
 */
export async function addToShoppingList(userId: string, incoming: ShoppingListIncomingItem[], options?: LineOptions): Promise<AddToListResult> {
  return shoppingListFor(userId).merge(incoming, options);
}
