"use client";

import { useCallback, useSyncExternalStore } from "react";

const EVENT = "pinch:recap-seen";
const keyFor = (userId: string) => `pinch:cookMonth:recapSeen:${userId}`;
/** For when storage is blocked: remembered until the page closes. */
const memory = new Map<string, string>();

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

/** The last month whose recap (PIN-194) this cook opened or closed in this browser, like "2026-11". */
export function useRecapSeen(userId: string | undefined): [string | null, (month: string) => void] {
  const key = keyFor(userId ?? "");
  const seen = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const setSeen = useCallback(
    (month: string) => {
      memory.set(key, month);
      try {
        window.localStorage.setItem(key, month);
      } catch {
        // Storage blocked: `memory` has it.
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );
  return [seen, setSeen];
}
