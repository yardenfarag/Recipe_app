import { startTransition, useSyncExternalStore } from "react";

/**
 * The recipe photo that was tapped last, so it can grow into the recipe's page and shrink back (PIN-196). The page
 * shows it at once, while the recipe loads. Kept for one card at a time: hundreds of named photos would be slow, and a
 * recipe can be on screen twice.
 */
export type OpenedPhoto = {
  /** Which card: the same recipe can be in the Library and in the plan. */
  card: string;
  /** The recipe, or the Hub card. */
  id: string;
  /** Null when the photo hadn't loaded yet, or there is none: the page fades in instead. */
  src: string | null;
  /** Where the card loaded it from: `src`, or a small copy of it, which the page shows until the full one is in (PIN-258). */
  loadedFrom?: string | null;
};

/** The name both ends of the animation share. The styles are in globals.css. */
export const OPENED_PHOTO = "recipe-photo";

/** How long after a tap the recipe still counts as being opened from it. */
const OPENING_MS = 3000;

let opened: OpenedPhoto | null = null;
let openedAt = 0;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Call in the link's onClick, before the page changes. */
export function openPhoto(photo: OpenedPhoto) {
  opened = photo;
  openedAt = Date.now();
  for (const listener of listeners) listener();
}

/** Whether this card's photo is the one that was opened. */
export function useIsOpenedCard(card: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => opened?.card === card,
    () => false,
  );
}

/** The photo that led to this page, or null when it was opened another way. */
export function useOpenedPhoto(id: string | null): OpenedPhoto | null {
  return useSyncExternalStore(
    subscribe,
    () => (opened !== null && opened.id === id ? opened : null),
    () => null,
  );
}

/**
 * Puts the loaded recipe on its page. While its photo is still growing, React holds a transition back until that ends;
 * a plain update would cut the animation short.
 */
export function showLoadedRecipe(id: string, update: () => void) {
  if (opened?.id === id && Date.now() - openedAt < OPENING_MS) startTransition(update);
  else update();
}
