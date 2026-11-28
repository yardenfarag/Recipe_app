"use client";

import { useSyncExternalStore } from "react";

import type { PantryItem } from "@shared/types/pantry";

type Cached = { userId: string; items: PantryItem[] };

const STORAGE_KEY = "pinch:pantry";

/** undefined: this browser's copy hasn't been looked at yet. */
let cached: Cached | null | undefined;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function parse(raw: string | null): Cached | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Cached>;
    return typeof value.userId === "string" && Array.isArray(value.items) ? { userId: value.userId, items: value.items } : null;
  } catch {
    return null;
  }
}

/**
 * The last pantry read for this account, for screens that show what's at home without reading the pantry themselves
 * (Tonight's pick, PIN-195): the Library never asks for it, so a visit costs no extra request. Every place that reads
 * the pantry puts what it got here (the Pantry page, the shopping-list skips, "What can I cook?"), and a copy is kept
 * in this browser, so the first Library visit of the day already has it. Signing out forgets it.
 */
export function rememberPantry(userId: string, items: PantryItem[]): void {
  if (cached?.userId === userId && cached.items === items) return;
  cached = { userId, items };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
  } catch {
    // Kept for this visit only.
  }
  notify();
}

/** On sign-out: the pantry doesn't outlast the session on this browser. */
export function forgetPantry(): void {
  cached = null;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing kept.
  }
  notify();
}

function read(): Cached | null {
  if (cached === undefined) {
    try {
      cached = parse(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      cached = null;
    }
  }
  return cached;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab read the pantry, or signed out.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    cached = undefined;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const readOnServer = () => null;

/** This account's pantry as last read on this browser, or null when it hasn't been read here yet. */
export function useCachedPantry(userId: string | null | undefined): PantryItem[] | null {
  const current = useSyncExternalStore(subscribe, read, readOnServer);
  return userId && current?.userId === userId ? current.items : null;
}
