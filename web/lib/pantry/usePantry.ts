"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { createPantryStore } from "@shared/lib/pantryStore";
import { perUser } from "@shared/lib/perUser";

import { useAuth } from "@/components/AuthProvider";
import { useHouseholdLive } from "@/lib/household/HouseholdProvider";
import { rememberPantry } from "@/lib/pantry/pantryCache";

/** The signed-in person's pantry, one copy for every screen. */
export const pantryFor = perUser(createPantryStore);
/** Stands in until the session is known. Never read or changed. */
const nobodys = createPantryStore("");

/**
 * The household's pantry (PIN-181, ADR 034): what is at home, by place. Changes show at once and are put back if
 * saving fails (shared/lib/pantryStore.ts, PIN-199), and the caller says so. When someone else in the household
 * changes it, it is read again. `items` is null while loading and when it couldn't be read (`failed`).
 */
export function usePantry() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const pantry = userId ? pantryFor(userId) : nobodys;
  const shown = useSyncExternalStore(pantry.subscribe, pantry.get, pantry.get);
  const [failed, setFailed] = useState(false);
  const items = pantry.isLoaded() ? shown : null;

  const read = useCallback(async () => {
    if (!userId) return;
    try {
      await pantry.refresh();
      setFailed(false);
    } catch {
      // What is on screen stays; with nothing there yet, the page says it couldn't be read.
      setFailed(true);
    }
  }, [pantry, setFailed, userId]);

  useEffect(() => {
    // Loads from the network, so state is set after the response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void read();
  }, [read]);

  useHouseholdLive("pantry", () => void read());

  // The Library's "I have most of it at home" filter starts from the last pantry read.
  useEffect(() => {
    if (userId && items) rememberPantry(userId, items);
  }, [items, userId]);

  const reload = () => {
    setFailed(false);
    return read();
  };

  return { items, failed: failed && items === null, reload, add: pantry.add, remove: pantry.remove, rename: pantry.rename, move: pantry.move };
}
