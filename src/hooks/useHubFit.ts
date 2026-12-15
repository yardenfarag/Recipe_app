import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { AFTER_DISMISS_FALLBACK_MS } from '@/hooks/useAfterSheetDismiss';
import { useAuth } from '@/hooks/useAuth';
import { hubFitsFor } from '@shared/lib/hubFit';

const never = () => () => undefined;

function useHubFits() {
  const userId = useAuth().user?.id;
  return userId ? hubFitsFor(userId) : null;
}

/** How far a recipe saved from the Hub is with being made the cook's own (shared/lib/hubFit.ts). Null: nothing going on. */
export function useHubFit(recipeId: string | undefined) {
  const fits = useHubFits();
  const status = useSyncExternalStore(fits?.subscribe ?? never, () => (recipeId && fits?.status(recipeId)) || null);
  return { fits, status };
}

/**
 * While `on`, the recipe's text stays as it is: a sheet is open over it, or the cook is cooking from it. A moment
 * longer too, so a sheet is gone before the recipe under it changes: on iOS that stalls the app otherwise (PIN-207).
 */
export function useHoldHubFit(recipeId: string | undefined, on: boolean) {
  const fits = useHubFits();
  useEffect(() => {
    if (!on || !recipeId || !fits) return;
    const release = fits.hold(recipeId);
    return () => {
      setTimeout(release, AFTER_DISMISS_FALLBACK_MS);
    };
  }, [fits, on, recipeId]);
}

/**
 * For the recipe's page: what to say while the recipe is being made theirs, and `onFitted` once it is, when the page is
 * `ready` to show it. `watched`: the page was open while Pinch worked on it. `fitted` stays true for the visit.
 */
export function useHubFitted(recipeId: string | undefined, ready: boolean, onFitted: (watched: boolean) => void) {
  const { fits, status } = useHubFit(recipeId);
  const [fittedId, setFittedId] = useState<string | null>(null);
  const watched = useRef(false);
  const latest = useRef(onFitted);
  useEffect(() => {
    latest.current = onFitted;
  });
  useEffect(() => {
    if (status === 'working' || status === 'saving') watched.current = true;
    if (status !== 'done' || !ready || !recipeId) return;
    fits?.take(recipeId);
    latest.current(watched.current);
    watched.current = false;
    setFittedId(recipeId);
  }, [fits, ready, recipeId, status]);
  const fitting: 'checking' | 'working' | null = status === 'checking' ? 'checking' : status ? 'working' : null;
  return { fits, fitting, fitted: recipeId != null && fittedId === recipeId };
}
