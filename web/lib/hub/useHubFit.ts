"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { hubFitsFor } from "@shared/lib/hubFit";

import { useAuth } from "@/components/AuthProvider";

const never = () => () => undefined;

function useHubFits() {
  const userId = useAuth().user?.id;
  return userId ? hubFitsFor(userId) : null;
}

/** How far a recipe saved from the Hub is with being made the cook's own (shared/lib/hubFit.ts). Null: nothing going on. */
export function useHubFit(recipeId: string) {
  const fits = useHubFits();
  const status = useSyncExternalStore(
    fits?.subscribe ?? never,
    () => fits?.status(recipeId) ?? null,
    () => null,
  );
  return { fits, status };
}

/** While `on`, the recipe's text stays as it is: the cook is in the middle of something with it. */
export function useHoldHubFit(recipeId: string | null, on: boolean) {
  const fits = useHubFits();
  useEffect(() => (on && recipeId ? fits?.hold(recipeId) : undefined), [fits, on, recipeId]);
}

/**
 * For the recipe's page: what to say while the recipe is being made theirs, and `onFitted` once it is, when the page is
 * `ready` to show it. `watched`: the page was open while Pinch worked on it. `fitted` stays true for the visit.
 */
export function useHubFitted(recipeId: string, ready: boolean, onFitted: (watched: boolean) => void) {
  const { fits, status } = useHubFit(recipeId);
  const [fittedId, setFittedId] = useState<string | null>(null);
  const watched = useRef(false);
  const latest = useRef(onFitted);
  useEffect(() => {
    latest.current = onFitted;
  });
  useEffect(() => {
    if (status === "working" || status === "saving") watched.current = true;
    if (status !== "done" || !ready) return;
    fits?.take(recipeId);
    latest.current(watched.current);
    watched.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the news comes from outside, once
    setFittedId(recipeId);
  }, [fits, ready, recipeId, status]);
  const fitting: "checking" | "working" | null = status === "checking" ? "checking" : status ? "working" : null;
  return { fits, fitting, fitted: fittedId === recipeId };
}
