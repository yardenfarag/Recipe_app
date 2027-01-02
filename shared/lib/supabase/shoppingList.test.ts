import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ShoppingListItem } from '../../types/shoppingList';
import { deleteShoppingListItems, insertShoppingListItems, updateShoppingListFields } from './shoppingList';

const mocks = vi.hoisted(() => {
  const calls: { op: string; ids?: string[]; rows?: Record<string, unknown>[] }[] = [];
  const gone = new Set<string>();
  const from = vi.fn(() => ({
    insert: (rows: Record<string, unknown>[]) => ({
      select: async () => {
        calls.push({ op: 'insert', rows });
        return { data: rows, error: null };
      },
    }),
    update: (row: Record<string, unknown>) => ({
      in: (_column: string, ids: string[]) => ({
        select: async () => {
          calls.push({ op: 'update', ids, rows: [row] });
          return { data: ids.filter((id) => !gone.has(id)).map((id) => ({ id, name: id, ...row })), error: null };
        },
      }),
    }),
    delete: () => ({
      in: async (_column: string, ids: string[]) => {
        calls.push({ op: 'delete', ids });
        return { error: null };
      },
    }),
  }));
  return { calls, gone, from };
});

vi.mock('./client', () => ({ supabase: { from: mocks.from } }));

const row = (name: string, more: Partial<ShoppingListItem> = {}): ShoppingListItem => ({
  id: name,
  name,
  quantity: 1,
  unit: null,
  checked: false,
  created_at: '2026-11-26T00:00:00.000Z',
  updated_at: '2026-11-26T00:00:00.000Z',
  ...more,
});

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.gone.clear();
});

describe('the rows of a line', () => {
  it('change in one request that says only what changed', async () => {
    mocks.gone.add('b');
    const saved = await updateShoppingListFields(['a', 'b', 'c'], { checked: true });
    expect(mocks.calls).toEqual([{ op: 'update', ids: ['a', 'b', 'c'], rows: [{ checked: true }] }]);
    // Someone else removed b meanwhile.
    expect(saved.map((item) => item.id)).toEqual(['a', 'c']);
  });

  it('keep the choice of line, and can give it up', async () => {
    const [kept] = await updateShoppingListFields(['a'], { lineGroup: 'separate' });
    expect(kept.lineGroup).toBe('separate');
    const [back] = await updateShoppingListFields(['a'], { name: 'salt', lineGroup: null });
    expect(mocks.calls[1].rows).toEqual([{ name: 'salt', line_group: null }]);
    expect(back).not.toHaveProperty('lineGroup');
  });

  it('are removed in one request', async () => {
    await deleteShoppingListItems(['a', 'b']);
    expect(mocks.calls).toEqual([{ op: 'delete', ids: ['a', 'b'] }]);
  });
});

describe('insertShoppingListItems', () => {
  it('sends the choice of line for every row or for none', async () => {
    await insertShoppingListItems('me', [row('a'), row('b')]);
    await insertShoppingListItems('me', [row('a'), row('b', { lineGroup: 'separate' })]);
    const [without, withChoice] = mocks.calls.map((call) => call.rows!);
    expect(without.some((one) => 'line_group' in one)).toBe(false);
    expect(withChoice.map((one) => one.line_group)).toEqual([null, 'separate']);
  });
});
