"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { EMPTY_KITCHEN_PROFILE, KITCHEN_WAIT_MS, type KitchenProfile } from "@shared/lib/kitchenProfile";

import { useAuth } from "@/components/AuthProvider";
import { kitchenMemory } from "@/lib/settings/kitchenMemory";

const NOBODY = { read: () => null, subscribe: () => () => undefined };

/**
 * The signed-in person's kitchen profile: at once when it was read before on this visit, then read again. `profile` is
 * null while it loads the first time, and for a guest. If it can't be read it is empty, so the recipe still shows, and
 * `known` is false: don't say anything about a cook's answers then, or save over them. `failed` tells that apart from
 * still loading, so a recipe that wasn't checked for allergies never looks like one without them (PIN-266).
 */
export function useKitchenProfile(): {
  profile: KitchenProfile | null;
  known: boolean;
  failed: boolean;
  /** Reads it again. Resolves to whether that worked. */
  retry: () => Promise<boolean>;
} {
  const userId = useAuth().user?.id;
  const memory = useMemo(() => (userId ? kitchenMemory(userId) : NOBODY), [userId]);
  const kept = useSyncExternalStore<KitchenProfile | null>(memory.subscribe, memory.read, NOBODY.read);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // No answer yet: say so now. One that still comes takes its place.
    const slow = setTimeout(() => setFailedFor(userId), KITCHEN_WAIT_MS);
    kitchenMemory(userId)
      .refresh(userId)
      .catch(() => {
        if (!cancelled) setFailedFor(userId);
      });
    return () => {
      cancelled = true;
      clearTimeout(slow);
    };
  }, [userId]);

  const retry = useCallback(async () => {
    if (!userId) return false;
    try {
      await kitchenMemory(userId).refresh(userId);
      return true;
    } catch {
      return false;
    }
  }, [userId]);

  if (kept) return { profile: kept, known: true, failed: false, retry };
  const failed = Boolean(userId) && failedFor === userId;
  return { profile: failed ? EMPTY_KITCHEN_PROFILE : null, known: false, failed, retry };
}
