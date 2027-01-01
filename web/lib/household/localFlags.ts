"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/** The Household settings page has been opened in this browser: the "New" badge on its row goes. */
export const HOUSEHOLD_SEEN_KEY = "pinch:household:seen";
/** "Not now" on the list's "Shop together" card. */
export const HOUSEHOLD_PROMO_DISMISSED_KEY = "pinch:household:promoDismissed";

/** The X on the Library's "Cooking for guests?" card (PIN-223). */
export const EVENTS_CARD_HIDDEN_KEY = "pinch:events:cardHidden";

/** The shopping list was shared last time, so its outline keeps the household's place at the top (PIN-255). */
export const HOUSEHOLD_SHARED_KEY = "pinch:household:shared";

const EVENT = "pinch:local-flag";
/** Flags set while this page is open, for when storage is blocked. */
const memory = new Set<string>();

function read(key: string): boolean {
  if (memory.has(key)) return true;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  // Another tab set it.
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * A yes/no remembered in this browser only (a per-viewer convenience: a badge seen, a card dismissed). Reads as
 * true on the server and before the browser has said, so nothing flashes in and out; storage that is blocked reads
 * as false, so the badge or card shows, which is harmless.
 */
export function useLocalFlag(key: string): [boolean, () => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => true,
  );
  const set = useCallback(() => {
    try {
      window.localStorage.setItem(key, "1");
    } catch {
      // Storage blocked: remembered until the page closes.
      memory.add(key);
    }
    window.dispatchEvent(new Event(EVENT));
  }, [key]);
  return [value, set];
}

/**
 * Something that takes a moment to load, as it was in this browser last time until it is known (`null`): for an outline
 * with the right shape. In the browser only, on a page that isn't drawn by the server.
 */
export function useLastKnown(key: string, value: boolean | null): boolean {
  const [before] = useState(() => read(key));
  useEffect(() => {
    if (value === null) return;
    try {
      if (value) window.localStorage.setItem(key, "1");
      else window.localStorage.removeItem(key);
    } catch {
      // Storage blocked: the outline is a little shorter next time.
    }
  }, [key, value]);
  return value ?? before;
}
