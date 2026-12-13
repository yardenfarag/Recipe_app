import { perUser } from "@shared/lib/perUser";
import { createShoppingListStore } from "@shared/lib/shoppingListStore";
import type { ShoppingListIncomingItem } from "@shared/types/shoppingList";

/** The signed-in person's list, one copy for every screen. Changes show at once (PIN-199). */
export const shoppingListFor = perUser((userId) => createShoppingListStore({ userId }));

export type AddToListMode =
  /** Every ingredient becomes its own line, as the recipe page does; names already listed are reported. */
  | "append"
  /** Same name and unit stack onto one line, as "From recipes" does. */
  | "merge";

export type AddToListResult = {
  /** Names that were already on the list (append mode). */
  alreadyOnList: string[];
  /** New lines (merge mode counts; in append mode every line is new). */
  addedCount: number;
  /** Lines stacked onto one already there (merge mode). */
  mergedCount: number;
};

/**
 * Adds ingredients from somewhere the list isn't on screen (a recipe, the plan), and waits until they are saved.
 * Reads the list fresh first, so lines added on the phone a moment ago are combined with, not lost.
 */
export async function addToShoppingList(userId: string, incoming: ShoppingListIncomingItem[], mode: AddToListMode): Promise<AddToListResult> {
  const list = shoppingListFor(userId);
  if (mode === "merge") return { alreadyOnList: [], ...(await list.merge(incoming)) };
  await list.refresh();
  const { alreadyOnList, saved } = list.add(incoming);
  await saved;
  return { alreadyOnList, addedCount: incoming.length, mergedCount: 0 };
}
