/**
 * The shopping list as it changes on screen, the same in both apps (PIN-199). Every change shows at once and is
 * undone if saving fails: see optimisticStore.ts. Reads are up to the app (on focus, or when someone else in the
 * household changed the list); one that lands mid-save can't undo what was just tapped.
 *
 * It holds the rows as they are saved. What is on screen are lines (shopping/lines.ts, ADR 057), so most changes take
 * all the ids of a line and save them in one request.
 */
import { createOptimisticStore } from './optimisticStore';
import { mayHaveSaved } from './saveLimit';
import { addedToLines, KEPT_SEPARATE, rememberSeparate, type LineFields, type LineOptions, type ShoppingLine } from './shopping/lines';
import { appendToShoppingList, sortShoppingListItems } from './shoppingListMerge';
import {
  clearShoppingList,
  deleteCheckedShoppingListItems,
  deleteShoppingListItems,
  fetchShoppingList,
  insertShoppingListItems,
  updateShoppingListFields,
  type ShoppingListFields,
} from './supabase/shoppingList';
import type { ShoppingListIncomingItem, ShoppingListItem } from '../types/shoppingList';

/** Where the list is kept: an account's (its household's) on the server, a guest's on the phone. */
export type ShoppingListPlace =
  | { userId: string }
  | { device: { read: () => Promise<ShoppingListItem[]>; write: (items: ShoppingListItem[]) => Promise<void> } };

/** For callers that don't show the list: names are compared as they are saved. */
const PLAIN: LineOptions = { language: 'en' };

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

  const isIn = (ids: string[]) => {
    const set = new Set(ids);
    return (item: ShoppingListItem) => set.has(item.id);
  };
  /** One row: only changes to that row wait for each other. Several: everything before is saved first. */
  const laneOf = (ids: string[]) => (ids.length === 1 ? ids[0] : undefined);

  /** Changes rows, each step in a request of its own. */
  function edit(steps: { ids: string[]; fields: ShoppingListFields }[]): Promise<void> {
    const updated_at = new Date().toISOString();
    const wanted = steps.filter((step) => step.ids.length > 0 && Object.keys(step.fields).length > 0);
    const ids = wanted.flatMap((step) => step.ids);
    if (ids.length === 0) return Promise.resolve();
    const edited = isIn(ids);
    const fieldsOf = (id: string) => {
      const { lineGroup, ...fields } = wanted.find((step) => step.ids.includes(id))!.fields;
      return { ...fields, ...(lineGroup !== undefined ? { lineGroup: lineGroup ?? undefined } : {}) };
    };
    return change((items) => items.map((item) => (edited(item) ? { ...item, ...fieldsOf(item.id), updated_at } : item)), {
      lane: laneOf(ids),
      save: async () => {
        const saved: Items = [];
        for (const step of wanted) saved.push(...(await updateShoppingListFields(step.ids, step.fields)));
        return new Map(saved.map((item) => [item.id, item]));
      },
      // Not in the answer: someone else in the household removed the row meanwhile. It's gone, not an error.
      settle: (items, saved) => items.flatMap((item) => (edited(item) ? [saved.get(item.id)].filter((row) => row !== undefined) : [item])),
    });
  }

  function insert(added: Items): Promise<void> {
    const ids = added.map((item) => item.id);
    const isAdded = isIn(ids);
    return change((items) => [...items.filter((item) => !isAdded(item)), ...added], {
      lane: laneOf(ids),
      save: () => insertShoppingListItems(userId!, added),
      settle: (items, saved) => [...items.filter((item) => !isAdded(item)), ...saved],
    });
  }

  function add(incoming: ShoppingListIncomingItem[], options: LineOptions = PLAIN) {
    const before = store.get();
    const appended = appendToShoppingList(before, incoming).slice(before.length);
    const added = rememberSeparate(appended, before, options).map((item) => (userId ? { ...item, addedBy: userId } : item));
    return { added: added.map((item) => item.id), ...addedToLines(before, added, options), saved: added.length > 0 ? insert(added) : Promise.resolve() };
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    /** Whether the list has been read: before that, an empty one means nothing. */
    isLoaded: () => loaded,
    refresh,

    /**
     * Adds rows as they are; lines.ts puts them on one line with the same food. Says which lines they joined. They are
     * on the list when this returns; `saved` settles with the server.
     */
    add,

    /** Adds recipes' ingredients to the list as it is now on the server, and waits until they are saved. */
    async merge(incoming: ShoppingListIncomingItem[], options?: LineOptions) {
      await refresh();
      const { joined, separate, newLines, saved } = add(incoming, options);
      await saved;
      const mergedCount = incoming.filter((item) => item.name.trim()).length - newLines;
      return { joined, separate, addedCount: newLines, mergedCount };
    },

    /** Ticks or unticks a line: all its rows together. */
    async toggleChecked(ids: string[]): Promise<void> {
      const rows = store.get().filter(isIn(ids));
      if (rows.length > 0) await edit([{ ids: rows.map((row) => row.id), fields: { checked: !rows[0].checked } }]);
    },

    /**
     * Saves what the cook changed on a line. A new name goes on all its rows, so they stay one line. A new amount is
     * the whole line's: one row carries it and the others say nothing.
     */
    async updateLine(line: ShoppingLine, { name, quantity, unit }: Partial<LineFields>): Promise<void> {
      const regrouped = line.items.some((item) => item.lineGroup) && name !== undefined;
      const naming: ShoppingListFields = { ...(name !== undefined ? { name } : {}), ...(regrouped ? { lineGroup: null } : {}) };
      const ids = line.items.map((item) => item.id);
      if (quantity === undefined) return edit([{ ids, fields: naming }]);
      return edit([
        { ids: [line.nameItemId], fields: { ...naming, quantity, unit: unit ?? null } },
        { ids: ids.filter((id) => id !== line.nameItemId), fields: { ...naming, quantity: null, unit: null } },
      ]);
    },

    /**
     * "Keep separate": each of these rows gets a line of its own, for everyone in the household, until the cook
     * combines them. `rest`: what they leave behind, which stays as it was.
     */
    keepSeparate: (ids: string[], rest: string[] = []): Promise<void> =>
      edit([
        { ids, fields: { lineGroup: KEPT_SEPARATE } },
        { ids: rest, fields: { lineGroup: rest.length > 1 ? rest[0] : KEPT_SEPARATE } },
      ]),

    /** "Combine": these rows share a line from now on. */
    combine: (ids: string[]): Promise<void> => edit([{ ids, fields: { lineGroup: ids[0] } }]),

    /** Takes a line off the list: all its rows. */
    async removeItems(ids: string[]): Promise<void> {
      const removed = isIn(ids);
      ids.forEach((id) => notRemoved.delete(id));
      await change((items) => items.filter((item) => !removed(item)), {
        lane: laneOf(ids),
        save: () =>
          deleteShoppingListItems(ids).catch((err: unknown) => {
            ids.forEach((id) => notRemoved.add(id));
            throw err;
          }),
      });
    },

    /**
     * Puts a removed line back where it was (Undo). Waits for the removal. If that failed, its rows never left the
     * server, so there is nothing to send and nothing that can fail: Undo works offline too.
     */
    async restoreItems(removed: ShoppingListItem[]): Promise<void> {
      const updated_at = new Date().toISOString();
      const back = removed.map((item) => ({ ...item, updated_at }));
      const isBack = isIn(back.map((item) => item.id));
      const put = (items: Items, rows: Items) => [...items.filter((item) => !isBack(item)), ...rows];
      await change((items) => put(items, back), {
        lane: laneOf(back.map((item) => item.id)),
        save: async () => {
          // They were removed in one request: all of them went, or none.
          const stillThere = back.filter((item) => notRemoved.delete(item.id)).length > 0;
          return stillThere ? null : insertShoppingListItems(userId!, back);
        },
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
