import { describe, expect, it } from 'vitest';

import { appendToShoppingList, normalizeShoppingName, sortShoppingListItems } from './shoppingListMerge';
import type { ShoppingListItem } from '../types/shoppingList';

function item(
  partial: Partial<ShoppingListItem> & Pick<ShoppingListItem, 'name'>,
): ShoppingListItem {
  return {
    id: partial.id ?? 'id-1',
    name: partial.name,
    quantity: partial.quantity ?? null,
    unit: partial.unit ?? null,
    checked: partial.checked ?? false,
    sourceRecipeIds: partial.sourceRecipeIds,
    created_at: partial.created_at ?? '2026-01-01T00:00:00.000Z',
    updated_at: partial.updated_at ?? '2026-01-01T00:00:00.000Z',
  };
}

describe('normalizeShoppingName', () => {
  it('trims, lowercases, and collapses whitespace', () => {
    expect(normalizeShoppingName('  Large  Eggs ')).toBe('large eggs');
  });
});

describe('appendToShoppingList', () => {
  it('always adds a new row, and leaves the ones there are alone', () => {
    const existing = [item({ id: 'a', name: 'Eggs', quantity: 3, checked: true })];
    const items = appendToShoppingList(existing, [{ name: ' eggs ', quantity: 2, unit: ' ' }]);
    expect(items[0]).toBe(existing[0]);
    expect(items[1]).toMatchObject({ name: 'eggs', quantity: 2, unit: null, checked: false });
    expect(items[1].sourceRecipeIds).toBeUndefined();
  });

  it('remembers the recipes, one or several, and skips empty names', () => {
    const items = appendToShoppingList([], [
      { name: 'Salt', quantity: null, unit: null, sourceRecipeId: 'r1' },
      { name: 'Oil', quantity: null, unit: null, sourceRecipeIds: ['r1', 'r2', 'r1'] },
      { name: '   ', quantity: 1, unit: null },
    ]);
    expect(items.map((one) => one.sourceRecipeIds)).toEqual([['r1'], ['r1', 'r2']]);
  });
});

describe('sortShoppingListItems', () => {
  it('puts unchecked items before checked and clusters names', () => {
    const sorted = sortShoppingListItems([
      item({ id: 'c', name: 'C', checked: true, created_at: '2026-01-01T00:00:00.000Z' }),
      item({ id: 'a2', name: 'A', checked: false, created_at: '2026-01-02T00:00:00.000Z' }),
      item({ id: 'b', name: 'B', checked: false, created_at: '2026-01-01T00:00:00.000Z' }),
      item({ id: 'a1', name: 'A', checked: false, created_at: '2026-01-01T00:00:00.000Z' }),
    ]);
    expect(sorted.map((i) => i.id)).toEqual(['a1', 'a2', 'b', 'c']);
  });
});
