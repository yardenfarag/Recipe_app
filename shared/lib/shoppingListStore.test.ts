import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ShoppingListItem } from '../types/shoppingList';

/** The household's list on the server, and whether it answers. */
const server = vi.hoisted(() => ({ rows: [] as ShoppingListItem[], fail: null as Error | null }));
vi.mock('./supabase/shoppingList', () => {
  const answer = async <T>(work: () => T): Promise<T> => {
    await Promise.resolve();
    if (server.fail) throw server.fail;
    return work();
  };
  const copy = (items: ShoppingListItem[]) => items.map((item) => ({ ...item }));
  return {
    fetchShoppingList: vi.fn(() => answer(() => copy(server.rows))),
    insertShoppingListItems: vi.fn((_user: string, items: ShoppingListItem[]) =>
      answer(() => {
        server.rows.push(...copy(items));
        return copy(items);
      }),
    ),
    updateShoppingListFields: vi.fn((id: string, fields: object) =>
      answer(() => {
        const row = server.rows.find((item) => item.id === id);
        return row ? { ...Object.assign(row, fields) } : null;
      }),
    ),
    deleteShoppingListItem: vi.fn((id: string) =>
      answer(() => {
        server.rows = server.rows.filter((item) => item.id !== id);
      }),
    ),
    deleteCheckedShoppingListItems: vi.fn(() =>
      answer(() => {
        server.rows = server.rows.filter((item) => !item.checked);
      }),
    ),
    clearShoppingList: vi.fn(() =>
      answer(() => {
        server.rows = [];
      }),
    ),
    syncMergedShoppingList: vi.fn((_user: string, before: ShoppingListItem[], next: ShoppingListItem[]) =>
      answer(() => {
        const gone = new Set(before.map((item) => item.id));
        server.rows = [...server.rows.filter((item) => !gone.has(item.id)), ...copy(next)];
        return copy(next);
      }),
    ),
  };
});

import { createShoppingListStore } from './shoppingListStore';
import { deleteShoppingListItem } from './supabase/shoppingList';

const line = (id: string, name: string, more: Partial<ShoppingListItem> = {}): ShoppingListItem => ({
  id,
  name,
  quantity: 1,
  unit: null,
  checked: false,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
  ...more,
});
const names = (items: ShoppingListItem[]) => items.map((item) => `${item.name}${item.checked ? '*' : ''}`).sort();
const offline = new TypeError('Failed to fetch');
const milk = { name: 'milk', quantity: 1, unit: null };

beforeEach(() => {
  server.rows = [line('a', 'apples'), line('b', 'bread')];
  server.fail = null;
});

async function openList() {
  const list = createShoppingListStore({ userId: 'me' });
  expect(list.isLoaded()).toBe(false);
  await list.refresh();
  expect(list.isLoaded()).toBe(true);
  return list;
}

describe('the shopping list on the server', () => {
  it('shows an added line at once, and saves it under the id it already has', async () => {
    const list = await openList();
    const { alreadyOnList, saved } = list.add([milk]);
    expect(alreadyOnList).toEqual([]);
    const shown = list.get().find((item) => item.name === 'milk')!;
    expect(shown.addedBy).toBe('me');
    await saved;
    expect(server.rows.find((item) => item.name === 'milk')?.id).toBe(shown.id);
    expect(list.get().filter((item) => item.name === 'milk')).toHaveLength(1);
  });

  it('a line ticked, then removed, before it was saved ends the same on the server', async () => {
    const list = await openList();
    const { saved } = list.add([milk, { name: 'eggs', quantity: null, unit: null }]);
    const [id, other] = ['milk', 'eggs'].map((name) => list.get().find((item) => item.name === name)!.id);
    const ticked = list.toggleChecked(id);
    const removed = list.removeItem(other);
    expect(names(list.get())).toEqual(['apples', 'bread', 'milk*']);
    await Promise.all([saved, ticked, removed]);
    expect(names(server.rows)).toEqual(['apples', 'bread', 'milk*']);
    expect(names(list.get())).toEqual(['apples', 'bread', 'milk*']);
  });

  it('tick, untick: ends unticked on both sides', async () => {
    const list = await openList();
    const taps = [list.toggleChecked('a'), list.toggleChecked('a')];
    expect(names(list.get())).toEqual(['apples', 'bread']);
    await Promise.all(taps);
    expect(names(server.rows)).toEqual(['apples', 'bread']);
    expect(names(list.get())).toEqual(['apples', 'bread']);
  });

  it('puts everything back when nothing can be saved', async () => {
    const list = await openList();
    server.fail = offline;
    const before = list.get();
    await expect(list.toggleChecked('a')).rejects.toBe(offline);
    await expect(list.removeItem('b')).rejects.toBe(offline);
    await expect(list.add([milk]).saved).rejects.toBe(offline);
    await expect(list.updateItem('a', { name: 'pears' })).rejects.toBe(offline);
    await expect(list.clearAll()).rejects.toBe(offline);
    expect(list.get()).toEqual(before);
  });

  it('a failed tick leaves the one next to it alone', async () => {
    const list = await openList();
    server.fail = offline;
    const failing = list.toggleChecked('a');
    await expect(failing).rejects.toBe(offline);
    server.fail = null;
    await list.toggleChecked('b');
    expect(names(list.get())).toEqual(['apples', 'bread*']);
  });

  it('ticking keeps a name someone else corrected meanwhile', async () => {
    const list = await openList();
    server.rows[0].name = 'green apples';
    await list.toggleChecked('a');
    expect(names(server.rows)).toEqual(['bread', 'green apples*']);
    expect(names(list.get())).toEqual(['bread', 'green apples*']);
  });

  it('a line someone else removed meanwhile goes, without an error', async () => {
    const list = await openList();
    server.rows = server.rows.filter((item) => item.id !== 'a');
    await list.toggleChecked('a');
    expect(names(list.get())).toEqual(['bread']);
  });

  it('clearing the ticked lines waits for an untick still on its way', async () => {
    server.rows = [line('a', 'apples', { checked: true }), line('b', 'bread', { checked: true })];
    const list = await openList();
    const untick = list.toggleChecked('a');
    const clear = list.clearChecked();
    expect(names(list.get())).toEqual(['apples']);
    await Promise.all([untick, clear]);
    expect(names(server.rows)).toEqual(['apples']);
  });

  it('stacks recipes onto the lines there are now, not the ones on screen', async () => {
    const list = await openList();
    server.rows[0].quantity = 5;
    const result = await list.merge([{ name: 'apples', quantity: 2, unit: null }, milk]);
    expect(result).toEqual({ addedCount: 1, mergedCount: 1 });
    expect(server.rows.find((item) => item.id === 'a')?.quantity).toBe(7);
    expect(names(list.get())).toEqual(['apples', 'bread', 'milk']);
  });

  it('combines lines with the same name, and undo brings a removed line back', async () => {
    server.rows = [line('a', 'apples'), line('a2', 'Apples', { quantity: 2 })];
    const list = await openList();
    await list.combineDuplicates('apples');
    expect(server.rows.map((item) => item.quantity)).toEqual([3]);
    const [item] = list.get();
    const removed = list.removeItem(item.id);
    const back = list.restoreItem(item);
    expect(list.get()).toHaveLength(1);
    await Promise.all([removed, back]);
    expect(server.rows.map((row) => row.id)).toEqual([item.id]);
  });
});

describe('Undo after removing a line', () => {
  it('offline, before the removal has failed: the line is back and nothing else is reported', async () => {
    const list = await openList();
    server.fail = offline;
    const [apples] = list.get();
    const removed = list.removeItem(apples.id);
    const back = list.restoreItem(apples);
    expect(names(list.get())).toEqual(['apples', 'bread']);
    await expect(removed).rejects.toBe(offline);
    await back;
    expect(names(list.get())).toEqual(['apples', 'bread']);
    expect(names(server.rows)).toEqual(['apples', 'bread']);
  });

  it('a removal that only half the connection took does not leave the line twice', async () => {
    const list = await openList();
    const [apples] = list.get();
    vi.mocked(deleteShoppingListItem).mockRejectedValueOnce(offline);
    const removed = list.removeItem(apples.id);
    const back = list.restoreItem(apples);
    await expect(removed).rejects.toBe(offline);
    await back;
    expect(names(server.rows)).toEqual(['apples', 'bread']);
    // And it can still be removed and put back afterwards.
    await list.removeItem(apples.id);
    expect(names(server.rows)).toEqual(['bread']);
    await list.restoreItem(apples);
    expect(names(server.rows)).toEqual(['apples', 'bread']);
  });

  it("keeps what someone else in the household changed in between", async () => {
    const list = await openList();
    const [apples] = list.get();
    await list.removeItem(apples.id);
    server.rows = [line('b', 'rye bread', { checked: true }), line('c', 'cheese')];
    await list.refresh();
    await list.restoreItem(apples);
    expect(names(list.get())).toEqual(['apples', 'cheese', 'rye bread*']);
    expect(names(server.rows)).toEqual(['apples', 'cheese', 'rye bread*']);
  });
});

describe("a guest's list on the phone", () => {
  it('a removed line comes back from Undo, with no connection involved', async () => {
    let kept = [line('a', 'apples'), line('b', 'bread')];
    const list = createShoppingListStore({
      device: {
        read: async () => kept,
        write: async (items) => {
          kept = items;
        },
      },
    });
    await list.refresh();
    const [apples] = list.get();
    await list.removeItem(apples.id);
    expect(names(kept)).toEqual(['bread']);
    await list.restoreItem(apples);
    expect(names(kept)).toEqual(['apples', 'bread']);
    expect(list.get().map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('writes every change to the device, on top of the one before', async () => {
    let kept = [line('a', 'apples')];
    const write = vi.fn(async (items: ShoppingListItem[]) => {
      kept = items;
    });
    const list = createShoppingListStore({ device: { read: async () => kept, write } });
    await list.refresh();
    await Promise.all([list.add([milk]).saved, list.toggleChecked('a')]);
    expect(names(kept)).toEqual(['apples*', 'milk']);
    expect(names(list.get())).toEqual(['apples*', 'milk']);
    write.mockRejectedValueOnce(new Error('full'));
    await expect(list.clearAll()).rejects.toThrow('full');
    expect(names(list.get())).toEqual(['apples*', 'milk']);
  });
});
