"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { pantryHomeNames } from "@shared/lib/pantry";
import { fetchPantryItems } from "@shared/lib/supabase/pantry";

import { useAuth } from "@/components/AuthProvider";
import { useHousehold } from "@/lib/household/HouseholdProvider";
import { rememberPantry, useCachedPantry } from "@/lib/pantry/pantryCache";

/**
 * Every name for what's at home, for the "I have most of it at home" filter. The pantry is read only while `wanted`
 * (the Filter panel is open, or the filter is on), so a plain visit to the Library costs no request. `names` is null
 * until it has been read here at least once.
 */
export function useHomeNames(wanted: boolean): { names: string[] | null; failed: boolean; retry: () => void } {
  const userId = useAuth().user?.id;
  const items = useCachedPantry(userId);
  const staples = useHousehold().household?.staples;
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!wanted || !userId) return;
    let cancelled = false;
    fetchPantryItems()
      .then((read) => {
        rememberPantry(userId, read);
        if (!cancelled) setFailed(false);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [wanted, userId, attempt]);

  const names = useMemo(() => (items ? pantryHomeNames(items, staples ?? []) : null), [items, staples]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // An older copy from this browser is good enough when the read fails.
  return { names, failed: failed && names == null, retry };
}
