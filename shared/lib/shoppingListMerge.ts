import { newId } from './newId';
import type { ShoppingListIncomingItem, ShoppingListItem } from '../types/shoppingList';

/** Trim, lowercase, collapse internal whitespace. */
export function normalizeShoppingName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function hasQuantity(quantity: number | null | undefined): boolean {
  return typeof quantity === 'number' && Number.isFinite(quantity);
}

/** Always new rows, after the ones there are: which of them share a line is decided when the list is shown (ADR 057). */
export function appendToShoppingList(
  existing: ShoppingListItem[],
  incoming: ShoppingListIncomingItem[],
  now = new Date().toISOString(),
): ShoppingListItem[] {
  const added = incoming
    .filter((next) => next.name.trim())
    .map((next): ShoppingListItem => {
      const sources = [...new Set([...(next.sourceRecipeIds ?? []), next.sourceRecipeId ?? ''].filter(Boolean))];
      return {
        id: newId(),
        name: next.name.trim(),
        quantity: hasQuantity(next.quantity) ? next.quantity : null,
        unit: next.unit?.trim() || null,
        checked: false,
        sourceRecipeIds: sources.length > 0 ? sources : undefined,
        created_at: now,
        updated_at: now,
      };
    });
  return [...existing, ...added];
}

/**
 * Unchecked first, then cluster same names together, then oldest first.
 */
export function sortShoppingListItems(items: ShoppingListItem[]): ShoppingListItem[] {
  return [...items].sort((a, b) => {
    if (a.checked !== b.checked) return a.checked ? 1 : -1;
    const nameCmp = normalizeShoppingName(a.name).localeCompare(normalizeShoppingName(b.name));
    if (nameCmp !== 0) return nameCmp;
    return a.created_at.localeCompare(b.created_at);
  });
}
