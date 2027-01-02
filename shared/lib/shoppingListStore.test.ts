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
    updateShoppingListFields: vi.fn((ids: string[], { lineGroup, ...fields }: { lineGroup?: string | null }) =>
      answer(() => {
        const rows = server.rows.filter((item) => ids.includes(item.id));
        return rows.map((row) => ({ ...Object.assign(row, fields, lineGroup === undefined ? {} : { lineGroup: lineGroup ?? undefined }) }));
      }),
    ),
    deleteShoppingListItems: vi.fn((ids: string[]) =>
      answer(() => {
        server.rows = server.rows.filter((item) => !ids.includes(item.id));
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
  };
});

import { addAmounts } from './shopping/amounts';
import { shoppingLines } from './shopping/lines';
import { createShoppingListStore, type ShoppingListStore } from './shoppingListStore';
import { deleteShoppingListItems, updateShoppingListFields } from './supabase/shoppingList';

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
/** What is on screen. */
const linesOf = (list: ShoppingListStore) => shoppingLines(list.get(), { language: 'en' });
const shown = (list: ShoppingListStore) =>
  linesOf(list).map((one) => `${one.name}${one.checked ? '*' : ''} ${addAmounts(one.amounts).map((amount) => amount.quantity).join('+')}`.trim());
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
    const { joined, separate, saved } = list.add([milk]);
    expect([joined, separate]).toEqual([[], []]);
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
    const ticked = list.toggleChecked([id]);
    const removed = list.removeItems([other]);
    expect(names(list.get())).toEqual(['apples', 'bread', 'milk*']);
    await Promise.all([saved, ticked, removed]);
    expect(names(server.rows)).toEqual(['apples', 'bread', 'milk*']);
    expect(names(list.get())).toEqual(['apples', 'bread', 'milk*']);
  });

  it('tick, untick: ends unticked on both sides', async () => {
    const list = await openList();
    const taps = [list.toggleChecked(['a']), list.toggleChecked(['a'])];
    expect(names(list.get())).toEqual(['apples', 'bread']);
    await Promise.all(taps);
    expect(names(server.rows)).toEqual(['apples', 'bread']);
    expect(names(list.get())).toEqual(['apples', 'bread']);
  });

  it('puts everything back when nothing can be saved', async () => {
    const list = await openList();
    server.fail = offline;
    const before = list.get();
    await expect(list.toggleChecked(['a'])).rejects.toBe(offline);
    await expect(list.removeItems(['b'])).rejects.toBe(offline);
    await expect(list.add([milk]).saved).rejects.toBe(offline);
    await expect(list.updateLine(linesOf(list).find((one) => one.id === 'a')!, { name: 'pears' })).rejects.toBe(offline);
    await expect(list.clearAll()).rejects.toBe(offline);
    expect(list.get()).toEqual(before);
  });

  it('a failed tick leaves the one next to it alone', async () => {
    const list = await openList();
    server.fail = offline;
    const failing = list.toggleChecked(['a']);
    await expect(failing).rejects.toBe(offline);
    server.fail = null;
    await list.toggleChecked(['b']);
    expect(names(list.get())).toEqual(['apples', 'bread*']);
  });

  it('ticking keeps a name someone else corrected meanwhile', async () => {
    const list = await openList();
    server.rows[0].name = 'green apples';
    await list.toggleChecked(['a']);
    expect(names(server.rows)).toEqual(['bread', 'green apples*']);
    expect(names(list.get())).toEqual(['bread', 'green apples*']);
  });

  it('a line someone else removed meanwhile goes, without an error', async () => {
    const list = await openList();
    server.rows = server.rows.filter((item) => item.id !== 'a');
    await list.toggleChecked(['a']);
    expect(names(list.get())).toEqual(['bread']);
  });

  it('clearing the ticked lines waits for an untick still on its way', async () => {
    server.rows = [line('a', 'apples', { checked: true }), line('b', 'bread', { checked: true })];
    const list = await openList();
    const untick = list.toggleChecked(['a']);
    const clear = list.clearChecked();
    expect(names(list.get())).toEqual(['apples']);
    await Promise.all([untick, clear]);
    expect(names(server.rows)).toEqual(['apples']);
  });

  it('adds recipes to the lines there are now, not the ones on screen, and leaves the rows alone', async () => {
    const list = await openList();
    server.rows[0].quantity = 5;
    const result = await list.merge([{ name: 'apples', quantity: 2, unit: null }, milk]);
    expect(result).toEqual({ joined: [{ name: 'apples', rest: ['a'] }], separate: [], addedCount: 1, mergedCount: 1 });
    expect(shown(list)).toEqual(['apples 7', 'bread 1', 'milk 1']);
    expect(server.rows.map((row) => row.quantity)).toEqual([5, 1, 2, 1]);
  });

  it('adding never unticks a line: bought food gets a fresh one', async () => {
    server.rows = [line('a', 'apples', { checked: true })];
    const list = await openList();
    const { joined, saved } = list.add([{ name: 'apples', quantity: 2, unit: null }]);
    await saved;
    expect(joined).toEqual([]);
    expect(shown(list)).toEqual(['apples 2', 'apples* 1']);
  });
});

describe('a line of several rows', () => {
  const salts = () => [
    line('s1', 'Salt', { quantity: 1, unit: 'tsp', sourceRecipeIds: ['r1'] }),
    line('s2', 'Fine sea salt', { quantity: 2, unit: 'tsp', sourceRecipeIds: ['r2'], created_at: '2026-12-02T00:00:00.000Z' }),
    line('b', 'bread'),
  ];
  const salt = (list: ShoppingListStore) => linesOf(list).find((one) => one.items.some((item) => item.id === 's1'))!;
  const ids = (list: ShoppingListStore) => salt(list).items.map((item) => item.id);

  beforeEach(() => {
    server.rows = salts();
    vi.mocked(updateShoppingListFields).mockClear();
  });

  it('ticks, unticks, goes and comes back whole, each in one request', async () => {
    const list = await openList();
    expect(shown(list)).toEqual(['bread 1', 'Fine sea salt 3']);
    await list.toggleChecked(ids(list));
    expect(vi.mocked(updateShoppingListFields).mock.calls).toEqual([[['s2', 's1'], { checked: true }]]);
    expect(names(server.rows)).toEqual(['Fine sea salt*', 'Salt*', 'bread']);
    await list.toggleChecked(ids(list));
    const { items } = salt(list);
    const removed = list.removeItems(ids(list));
    expect(shown(list)).toEqual(['bread 1']);
    await Promise.all([removed, list.restoreItems(items)]);
    expect(shown(list)).toEqual(['bread 1', 'Fine sea salt 3']);
    expect(names(server.rows)).toEqual(['Fine sea salt', 'Salt', 'bread']);
  });

  it('is put back whole when nothing can be saved, and Undo works then too', async () => {
    const list = await openList();
    server.fail = offline;
    const before = list.get();
    const { items } = salt(list);
    await expect(list.toggleChecked(ids(list))).rejects.toBe(offline);
    await expect(list.keepSeparate(ids(list))).rejects.toBe(offline);
    await expect(list.updateLine(salt(list), { quantity: 5, unit: 'g' })).rejects.toBe(offline);
    expect(list.get()).toEqual(before);
    const removed = list.removeItems(ids(list));
    const back = list.restoreItems(items);
    await expect(removed).rejects.toBe(offline);
    await back;
    expect(shown(list)).toEqual(['bread 1', 'Fine sea salt 3']);
  });

  it('a new amount is the whole line’s; the names and recipes stay', async () => {
    const list = await openList();
    await list.updateLine(salt(list), { quantity: 1, unit: 'kg' });
    expect(shown(list)).toEqual(['bread 1', 'Fine sea salt 1']);
    expect(salt(list).recipeCount).toBe(2);
    expect(server.rows.slice(0, 2).map((row) => [row.name, row.quantity, row.unit])).toEqual([
      ['Salt', null, null],
      ['Fine sea salt', 1, 'kg'],
    ]);
  });

  it('a new name goes on every row, so it stays one line', async () => {
    const list = await openList();
    await list.updateLine(salt(list), { name: 'Kosher salt' });
    expect(shown(list)).toEqual(['bread 1', 'Kosher salt 3']);
  });

  it('"Keep separate" lasts: after opening the app again, and after another recipe', async () => {
    const list = await openList();
    await list.keepSeparate(ids(list));
    expect(shown(list)).toEqual(['bread 1', 'Fine sea salt 2', 'Salt 1']);
    const again = await openList();
    expect(shown(again)).toEqual(['bread 1', 'Fine sea salt 2', 'Salt 1']);
    await again.merge([{ name: 'Salt', quantity: 4, unit: 'tsp', sourceRecipeId: 'r3' }]);
    expect(shown(again)).toEqual(['bread 1', 'Fine sea salt 2', 'Salt 1', 'Salt 4']);
    // Also once the first ones are bought and cleared.
    await again.toggleChecked(['s1']);
    await again.clearChecked();
    const { joined, separate, saved } = again.add([{ name: 'salt', quantity: 5, unit: 'tsp' }]);
    await saved;
    expect([joined, separate]).toEqual([[], ['salt']]);
  });

  it('"Keep separate" on what was just added leaves the line it joined as it was', async () => {
    const list = await openList();
    const { added, joined, saved } = list.add([{ name: 'salt', quantity: 5, unit: 'tsp' }]);
    await saved;
    expect(shown(list)).toEqual(['bread 1', 'Fine sea salt 8']);
    await list.keepSeparate(added, joined[0].rest);
    expect(shown(list)).toEqual(['bread 1', 'salt 5', 'Salt 3']);
  });

  it('"Combine" puts different kinds on one line, also after opening the app again', async () => {
    server.rows = [line('o1', 'onion'), line('o2', 'red onion')];
    const list = await openList();
    expect(shown(list)).toEqual(['onion 1', 'red onion 1']);
    await list.combine(['o1', 'o2']);
    expect(shown(await openList())).toEqual(['onion 2']);
  });
});

describe('Undo after removing a line', () => {
  it('offline, before the removal has failed: the line is back and nothing else is reported', async () => {
    const list = await openList();
    server.fail = offline;
    const [apples] = list.get();
    const removed = list.removeItems([apples.id]);
    const back = list.restoreItems([apples]);
    expect(names(list.get())).toEqual(['apples', 'bread']);
    await expect(removed).rejects.toBe(offline);
    await back;
    expect(names(list.get())).toEqual(['apples', 'bread']);
    expect(names(server.rows)).toEqual(['apples', 'bread']);
  });

  it('a removal that only half the connection took does not leave the line twice', async () => {
    const list = await openList();
    const [apples] = list.get();
    vi.mocked(deleteShoppingListItems).mockRejectedValueOnce(offline);
    const removed = list.removeItems([apples.id]);
    const back = list.restoreItems([apples]);
    await expect(removed).rejects.toBe(offline);
    await back;
    expect(names(server.rows)).toEqual(['apples', 'bread']);
    // And it can still be removed and put back afterwards.
    await list.removeItems([apples.id]);
    expect(names(server.rows)).toEqual(['bread']);
    await list.restoreItems([apples]);
    expect(names(server.rows)).toEqual(['apples', 'bread']);
  });

  it("keeps what someone else in the household changed in between", async () => {
    const list = await openList();
    const [apples] = list.get();
    await list.removeItems([apples.id]);
    server.rows = [line('b', 'rye bread', { checked: true }), line('c', 'cheese')];
    await list.refresh();
    await list.restoreItems([apples]);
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
    await list.removeItems([apples.id]);
    expect(names(kept)).toEqual(['bread']);
    await list.restoreItems([apples]);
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
    await Promise.all([list.add([milk]).saved, list.toggleChecked(['a'])]);
    expect(names(kept)).toEqual(['apples*', 'milk']);
    expect(names(list.get())).toEqual(['apples*', 'milk']);
    write.mockRejectedValueOnce(new Error('full'));
    await expect(list.clearAll()).rejects.toThrow('full');
    expect(names(list.get())).toEqual(['apples*', 'milk']);
  });
});
