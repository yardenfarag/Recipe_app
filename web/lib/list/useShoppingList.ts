"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { createShoppingListStore } from "@shared/lib/shoppingListStore";

import { useAuth } from "@/components/AuthProvider";
import { useHouseholdLive } from "@/lib/household/HouseholdProvider";
import { shoppingListFor } from "@/lib/list/shoppingListSync";

export type { ItemPatch } from "@shared/lib/shoppingListStore";

/** Stands in until the session is known. Never read or changed. */
const nobodys = createShoppingListStore({ userId: "" });

/**
 * The signed-in person's shopping list: the same rows the mobile app reads, so a change on either shows on the
 * other. Every change shows at once and is put back if saving fails (shared/lib/shoppingListStore.ts, PIN-199); the
 * promise then rejects, for the screen to say so. The list is read again when the tab comes back into view, so what
 * was ticked on the phone in the shop is there on return, and when someone else in the household changes it (live,
 * ADR 034). All screens share one copy.
 */
export function useShoppingList() {
  const { user } = useAuth();
  const userId = user?.id;
  const list = userId ? shoppingListFor(userId) : nobodys;
  const items = useSyncExternalStore(list.subscribe, list.get, list.get);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      await list.refresh();
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "load failed");
    }
  }, [list, userId]);

  useEffect(() => {
    // Loads from the network, so state is set after the response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  useHouseholdLive("list", () => void refresh());

  return { ...list, items, loading: !list.isLoaded() && error === null, error, refresh };
}
