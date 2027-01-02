import type { UnitSystem } from "@shared/lib/unitSystem";
import type { MeasurementSystem } from "@shared/lib/convertMeasurement";
import { ingredientAmountIsUnknown } from "@shared/lib/displayIngredientAmount";
import { pickIngredientAmount } from "@shared/lib/ingredientAmounts";
import type { ShoppingLine } from "@shared/lib/shopping/lines";
import { SHOPPING_AISLE_ORDER, type ShoppingAisle } from "@shared/lib/shoppingAisles";
import type { ShoppingListIncomingItem } from "@shared/types/shoppingList";
import type { Ingredient } from "@shared/types/recipe";

export type AisleGroup = { aisle: ShoppingAisle; lines: ShoppingLine[] };

/**
 * The list as the shop is laid out, the way the mobile list screen (src/app/(tabs)/list.tsx) builds it: lines still
 * to buy in aisle order (empty aisles left out), then everything checked in one group at the end. Within a group
 * the lines keep their order (shoppingLines: A to Z).
 */
export function groupShoppingList(lines: ShoppingLine[]): { groups: AisleGroup[]; checked: ShoppingLine[] } {
  const unchecked = lines.filter((line) => !line.checked);
  const groups = SHOPPING_AISLE_ORDER.map((aisle) => ({
    aisle,
    lines: unchecked.filter((line) => line.aisle === aisle),
  })).filter((group) => group.lines.length > 0);
  return { groups, checked: lines.filter((line) => line.checked) };
}

/** Every line in the order it is shown: the aisle groups, then the checked ones. Keyboard moves follow this. */
export function displayOrder(lines: ShoppingLine[]): ShoppingLine[] {
  const { groups, checked } = groupShoppingList(lines);
  return [...groups.flatMap((group) => group.lines), ...checked];
}

/** Where focus goes when an item leaves its place: the one after it, else the one before, else nowhere. */
export function neighbourId(order: ShoppingLine[], id: string): string | null {
  const index = order.findIndex((item) => item.id === id);
  if (index === -1) return null;
  return order[index + 1]?.id ?? order[index - 1]?.id ?? null;
}

/**
 * Reads the amount typed in the quantity field. Empty means no amount; anything that is not a positive number is
 * refused, as on mobile. A comma works as the decimal point too ("1,5"), since half the languages write it so.
 */
export function parseQuantity(text: string): { ok: true; quantity: number | null } | { ok: false } {
  const trimmed = text.trim().replace(",", ".");
  if (!trimmed) return { ok: true, quantity: null };
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return { ok: false };
  return { ok: true, quantity: parsed };
}

/**
 * One ingredient as a list line, in the measuring system the person reads recipes in. An amount the source never
 * gave goes on the list without a number, as on mobile (src/components/RecipeView.tsx and useShoppingList).
 */
export function ingredientToListItem(
  ingredient: Ingredient,
  system: MeasurementSystem,
  recipeId?: string,
  units?: UnitSystem,
): ShoppingListIncomingItem {
  const amount = pickIngredientAmount(ingredient, system, units);
  const known = !ingredientAmountIsUnknown(ingredient, system) && Number.isFinite(amount.quantity) && amount.quantity > 0;
  return {
    name: ingredient.name,
    quantity: known ? amount.quantity : null,
    unit: amount.unit?.trim() ? amount.unit.trim() : null,
    ...(recipeId ? { sourceRecipeId: recipeId } : {}),
  };
}
