/**
 * The household's pantry as it changes on screen, the same in both apps (PIN-199). Every change shows at once and is
 * undone if saving fails: see optimisticStore.ts.
 */
import { isNetworkError } from './networkError';
import { newId } from './newId';
import { createOptimisticStore } from './optimisticStore';
import {
  deletePantryItems,
  fetchPantryItems,
  movePantryItem,
  renamePantryItem,
  upsertPantryItems,
  type NewPantryItem,
} from './supabase/pantry';
import type { PantryItem, PantryPlace } from '../types/pantry';

type Items = PantryItem[];

export type PantryStore = ReturnType<typeof createPantryStore>;

/** The server keeps one row per product and place; this is how it tells them apart. */
const rowKey = (item: { name: string; nameEn?: string; place: PantryPlace }) =>
  `${item.place}|${(item.nameEn?.trim() || item.name.trim().replace(/\s+/g, ' ')).toLowerCase()}`;

export function createPantryStore(userId: string) {
  const store = createOptimisticStore<Items>([]);
  let loaded = false;
  /** Added items get their real id from the server: it may know the product already. Until then they have their own. */
  const realIds = new Map<string, string>();
  const real = (id: string) => realIds.get(id) ?? id;

  async function refresh(): Promise<void> {
    await store.read(async () => {
      const items = await fetchPantryItems();
      loaded = true;
      return items;
    });
  }

  async function change<Saved>(
    apply: (items: Items) => Items,
    save: () => Promise<Saved>,
    { lane, settle }: { lane?: string; settle?: (items: Items, saved: Saved) => Items } = {},
  ): Promise<Saved> {
    try {
      return await store.change({ apply, save, settle, lane });
    } catch (err) {
      // It may have half happened. Without a connection there is nothing to ask.
      if (!isNetworkError(err)) void refresh().catch(() => undefined);
      throw err;
    }
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    isLoaded: () => loaded,
    refresh,
    /** For a pantry another part of the app has just read. */
    replace(items: Items): void {
      loaded = true;
      store.replace(items);
    },

    /** Adds items; one that is already in that place is only marked as seen again. */
    async add(rows: NewPantryItem[]): Promise<Items> {
      const at = new Date().toISOString();
      const added: Items = rows
        .filter((row) => row.name.trim())
        .map((row) => ({
          id: newId(),
          name: row.name.trim(),
          nameEn: row.nameEn ?? '',
          brand: row.brand ?? '',
          place: row.place,
          aisle: row.aisle ?? 'other',
          source: row.source,
          addedAt: at,
          lastSeenAt: at,
          addedBy: userId,
        }));
      const ids = new Set(added.map((item) => item.id));
      return change(
        (items) => {
          const there = new Set(items.map(rowKey));
          return [...items, ...added.filter((item) => !there.has(rowKey(item)))];
        },
        async () => {
          const saved = await upsertPantryItems(userId, rows);
          for (const item of added) {
            const row = saved.find((other) => rowKey(other) === rowKey(item));
            if (row) realIds.set(item.id, row.id);
          }
          return saved;
        },
        { settle: (items, saved) => [...items.filter((item) => !ids.has(item.id) && !saved.some((row) => row.id === item.id)), ...saved] },
      );
    },

    async remove(ids: string[]): Promise<void> {
      await change(
        (items) => items.filter((item) => !ids.some((id) => item.id === id || item.id === real(id))),
        () => deletePantryItems(ids.map(real)),
        { lane: ids.length === 1 ? ids[0] : undefined },
      );
    },

    async rename(id: string, name: string): Promise<void> {
      await change(
        (items) => items.map((item) => (item.id === id || item.id === real(id) ? { ...item, name, nameEn: '' } : item)),
        () => renamePantryItem(real(id), name),
        { lane: id },
      );
    },

    async move(id: string, place: PantryPlace): Promise<void> {
      await change(
        (items) => items.map((item) => (item.id === id || item.id === real(id) ? { ...item, place } : item)),
        () => movePantryItem(real(id), place),
        { lane: id },
      );
    },
  };
}
