"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from "@shared/lib/kitchenProfile";

import { useAuth } from "@/components/AuthProvider";
import { kitchenMemory } from "@/lib/settings/kitchenMemory";

const NOBODY = { read: () => null, subscribe: () => () => undefined };

/**
 * The signed-in person's kitchen profile: at once when it was read before on this visit, then read again. `profile` is
 * null while it loads the first time, and for a guest. If it can't be read it is empty, so the recipe still shows, and
 * `known` is false: don't say anything about a cook's answers then, or save over them.
 */
export function useKitchenProfile(): { profile: KitchenProfile | null; known: boolean } {
  const userId = useAuth().user?.id;
  const memory = useMemo(() => (userId ? kitchenMemory(userId) : NOBODY), [userId]);
  const kept = useSyncExternalStore<KitchenProfile | null>(memory.subscribe, memory.read, NOBODY.read);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    kitchenMemory(userId)
      .refresh(userId)
      .catch(() => {
        if (!cancelled) setFailedFor(userId);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (kept) return { profile: kept, known: true };
  return { profile: userId && failedFor === userId ? EMPTY_KITCHEN_PROFILE : null, known: false };
}
