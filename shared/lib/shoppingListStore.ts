/**
 * The shopping list as it changes on screen, the same in both apps (PIN-199). Every change shows at once and is
 * undone if saving fails: see optimisticStore.ts. Reads are up to the app (on focus, or when someone else in the
 * household changed the list); one that lands mid-save can't undo what was just tapped.
 */
import { createOptimisticStore } from './optimisticStore';
import { mayHaveSaved } from './saveLimit';
import { appendToShoppingList, combineDuplicatesForName, mergeIntoShoppingList, sortShoppingListItems } from './shoppingListMerge';
import {
  clearShoppingList,
  deleteCheckedShoppingListItems,
  deleteShoppingListItem,
  fetchShoppingList,
  insertShoppingListItems,
  syncMergedShoppingList,
  updateShoppingListFields,
  type ShoppingListFields,
} from './supabase/shoppingList';
import type { ShoppingListIncomingItem, ShoppingListItem } from '../types/shoppingList';

/** Where the list is kept: an account's (its household's) on the server, a guest's on the phone. */
export type ShoppingListPlace =
  | { userId: string }
  | { device: { read: () => Promise<ShoppingListItem[]>; write: (items: ShoppingListItem[]) => Promise<void> } };

export type ItemPatch = { name?: string; quantity?: number | null; unit?: string | null };

type Items = ShoppingListItem[];
type Edit = (items: Items) => Items;

export type ShoppingListStore = ReturnType<typeof createShoppingListStore>;

export function createShoppingListStore(place: ShoppingListPlace) {
  const store = createOptimisticStore<Items>([]);
  const userId = 'userId' in place ? place.userId : null;
  const device = 'device' in place ? place.device : null;
  let loaded = false;
  /** Lines the server wouldn't let go of (offline, say): Undo has nothing to put back there. */
  const notRemoved = new Set<string>();

  async function refresh(): Promise<void> {
    await store.read(async () => {
      const items = sortShoppingListItems(await (device ? device.read() : fetchShoppingList()));
      loaded = true;
      return items;
    });
  }

  async function change<Saved>(
    edit: Edit,
    onServer: { save: () => Promise<Saved>; settle?: (items: Items, saved: Saved, without: Items) => Items; lane?: string },
  ): Promise<void> {
    const apply: Edit = (items) => sortShoppingListItems(edit(items));
    if (device) {
      // One after another, each on the list as it is saved by then.
      await store.change({ apply, save: async () => device.write(apply(await device.read())) });
      return;
    }
    const { settle } = onServer;
    try {
      await store.change<Saved>({
        apply,
        save: onServer.save,
        lane: onServer.lane,
        settle: settle && ((items, saved, without) => sortShoppingListItems(settle(items, saved, without))),
      });
    } catch (err) {
      // It may have half happened. Without a connection there is nothing to ask.
      if (mayHaveSaved(err)) void refresh().catch(() => undefined);
      throw err;
    }
  }

  const find = (id: string) => store.get().find((item) => item.id === id);

  function edit(id: string, fields: ShoppingListFields): Promise<void> {
    const updated_at = new Date().toISOString();
    return change((items) => items.map((item) => (item.id === id ? { ...item, ...fields, updated_at } : item)), {
      lane: id,
      save: () => updateShoppingListFields(id, fields),
      // Nothing came back: someone else in the household removed the line meanwhile. It's gone, not an error.
      settle: (items, saved) => items.flatMap((item) => (item.id !== id ? [item] : saved ? [saved] : [])),
    });
  }

  function insert(added: Items): Promise<void> {
    const ids = new Set(added.map((item) => item.id));
    return change((items) => [...items.filter((item) => !ids.has(item.id)), ...added], {
      // One line: ticking or removing it waits for this, and nothing else does.
      lane: added.length === 1 ? added[0].id : undefined,
      save: () => insertShoppingListItems(userId!, added),
      settle: (items, saved) => [...items.filter((item) => !ids.has(item.id)), ...saved],
    });
  }

  /** Takes the list from what it is to `next`, writing only the lines that differ. */
  function rewrite(next: Items): Promise<void> {
    const before = store.get();
    const known = new Map(before.map((item) => [item.id, item]));
    const kept = new Set(next.map((item) => item.id));
    const written = next.filter((item) => JSON.stringify(known.get(item.id)) !== JSON.stringify(item));
    const replaced = new Set([...written.map((item) => item.id), ...before.filter((item) => !kept.has(item.id)).map((item) => item.id)]);
    const put = (items: Items, lines: Items) => [...items.filter((item) => !replaced.has(item.id)), ...lines];
    return change((items) => put(items, written), {
      save: () => syncMergedShoppingList(userId!, before.filter((item) => replaced.has(item.id)), written),
      settle: put,
    });
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    /** Whether the list has been read: before that, an empty one means nothing. */
    isLoaded: () => loaded,
    refresh,

    /**
     * Adds lines as they are: a name already listed gets a second line, and is reported in `alreadyOnList`. They are
     * on the list when this returns; `saved` settles with the server.
     */
    add(incoming: ShoppingListIncomingItem[]): { alreadyOnList: string[]; saved: Promise<void> } {
      const before = store.get();
      const { items, alreadyOnList } = appendToShoppingList(before, incoming);
      const added = items.slice(before.length).map((item) => (userId ? { ...item, addedBy: userId } : item));
      return { alreadyOnList, saved: added.length > 0 ? insert(added) : Promise.resolve() };
    },

    /** Adds recipes' ingredients, stacking the same name and unit onto one line. On a fresh copy: amounts are summed. */
    async merge(incoming: ShoppingListIncomingItem[]): Promise<{ addedCount: number; mergedCount: number }> {
      await refresh();
      const { items, addedCount, mergedCount } = mergeIntoShoppingList(store.get(), incoming);
      await rewrite(items);
      return { addedCount, mergedCount };
    },

    /** Folds every line with this name into one per unit. */
    async combineDuplicates(name: string): Promise<void> {
      const before = store.get();
      const next = combineDuplicatesForName(before, name);
      if (next.length !== before.length) await rewrite(next);
    },

    async toggleChecked(id: string): Promise<void> {
      const item = find(id);
      if (item) await edit(id, { checked: !item.checked });
    },

    async updateItem(id: string, patch: ItemPatch): Promise<void> {
      const fields: ShoppingListFields = {};
      const name = patch.name?.trim();
      if (name) fields.name = name;
      if (patch.quantity !== undefined) fields.quantity = patch.quantity;
      if (patch.unit !== undefined) fields.unit = patch.unit?.trim() || null;
      if (find(id)) await edit(id, fields);
    },

    async removeItem(id: string): Promise<void> {
      notRemoved.delete(id);
      await change((items) => items.filter((item) => item.id !== id), {
        lane: id,
        save: () =>
          deleteShoppingListItem(id).catch((err: unknown) => {
            notRemoved.add(id);
            throw err;
          }),
      });
    },

    /**
     * Puts a removed line back where it was (Undo). Waits for the removal. If that failed, the line never left the
     * server, so there is nothing to send and nothing that can fail: Undo works offline too.
     */
    async restoreItem(item: ShoppingListItem): Promise<void> {
      const back = { ...item, updated_at: new Date().toISOString() };
      const put = (items: Items, lines: Items) => [...items.filter((other) => other.id !== item.id), ...lines];
      await change((items) => put(items, [back]), {
        lane: item.id,
        save: async () => (notRemoved.delete(item.id) ? null : insertShoppingListItems(userId!, [back])),
        settle: (items, saved, without) => (saved ? put(items, saved) : without),
      });
    },

    async clearChecked(): Promise<void> {
      const checked = new Set(store.get().filter((item) => item.checked).map((item) => item.id));
      await change((items) => items.filter((item) => !checked.has(item.id)), { save: deleteCheckedShoppingListItems });
    },

    async clearAll(): Promise<void> {
      const all = new Set(store.get().map((item) => item.id));
      await change((items) => items.filter((item) => !all.has(item.id)), { save: clearShoppingList });
    },
  };
}
