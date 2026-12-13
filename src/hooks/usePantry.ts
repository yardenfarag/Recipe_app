import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { readPantryCopy, savePantryCopy } from '@/lib/savedPantry';
import { createPantryStore } from '@shared/lib/pantryStore';
import { perUser } from '@shared/lib/perUser';
import type { PantryItem } from '@shared/types/pantry';

export type PantryStatus = 'loading' | 'ready' | 'failed';

/**
 * The signed-in person's pantry, one copy for every screen. Changes made with it show at once and are put back if
 * saving fails (shared/lib/pantryStore.ts, PIN-199).
 */
export const pantryFor = perUser((userId) => {
  const pantry = createPantryStore(userId);
  // Kept on the phone for Tonight's pick (PIN-195); without it, the pick is as before.
  pantry.subscribe(() => {
    if (pantry.isLoaded()) void savePantryCopy(userId, pantry.get()).catch(() => undefined);
  });
  return pantry;
});

/** A guest has no pantry: always empty, and never changed. */
const nobodys = createPantryStore('');
const storeOf = (userId: string | null | undefined) => (userId ? pantryFor(userId) : nobodys);

/** This account's pantry, if it was read in this session. */
export function cachedPantry(userId: string | null | undefined): PantryItem[] | null {
  const pantry = storeOf(userId);
  return pantry.isLoaded() ? pantry.get() : null;
}

/**
 * Someone in the household changed the pantry (households, PIN-181): read it again, so every open `usePantry` shows
 * it. Only when this account's pantry was read already; a failed read keeps what is shown.
 */
export async function reloadPantryCache(userId: string): Promise<void> {
  const pantry = pantryFor(userId);
  if (pantry.isLoaded()) await pantry.refresh().catch(() => undefined);
}

/**
 * The signed-in person's pantry (PIN-181), read when `active` turns true. Guests have none: their list is always
 * empty and ready. A failed read keeps what was there. `add`, `remove` and `move` show at once, and reject with the
 * change put back when saving fails.
 */
export function usePantry(active = true) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const pantry = storeOf(userId);
  const items = useSyncExternalStore(pantry.subscribe, pantry.get);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async (): Promise<void> => {
    if (!userId) return;
    setFailed(false);
    await pantry.refresh().catch(() => setFailed(true));
  }, [pantry, userId]);

  useEffect(() => {
    if (active) void reload();
  }, [active, reload]);

  const status: PantryStatus = !userId || pantry.isLoaded() ? 'ready' : failed ? 'failed' : 'loading';
  return { items, status, reload, userId, add: pantry.add, remove: pantry.remove, move: pantry.move };
}

/**
 * What's at home for Tonight's pick (PIN-195), without reading the pantry: what another screen read in this session,
 * or the copy kept on the phone from last time. `ready` turns true once that copy has been looked at, so the pick
 * isn't chosen (and kept for the day) before the pantry is known. `items` is null when there is none.
 */
export function useSavedPantry(): { items: PantryItem[] | null; ready: boolean } {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const pantry = storeOf(userId);
  const current = useSyncExternalStore(pantry.subscribe, pantry.get);
  const [copy, setCopy] = useState<{ userId: string; items: PantryItem[] | null } | null>(null);
  const known = pantry.isLoaded();

  useEffect(() => {
    if (!userId || known) return;
    let active = true;
    readPantryCopy(userId)
      .catch(() => null)
      .then((items) => {
        if (active) setCopy({ userId, items });
      });
    return () => {
      active = false;
    };
  }, [known, userId]);

  if (!userId) return { items: null, ready: true };
  if (known) return { items: current, ready: true };
  return copy?.userId === userId ? { items: copy.items, ready: true } : { items: null, ready: false };
}
