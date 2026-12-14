/**
 * The Library's recipes, kept in memory while the app is open (PIN-174).
 *
 * Other screens that list recipes (the cookbook, "add from recipes") start from it instead of fetching every recipe
 * again: over a second with 300 recipes on a phone. The Library itself stays mounted while hidden (PIN-175) and
 * takes what changed here each time it shows. `useRecipes` shows what is here at once and then refreshes it
 * quietly, so a change made elsewhere still shows.
 *
 * A change to a recipe (a heart, a new name, a delete) is made here the moment it is tapped, wherever that was, and
 * every open screen with recipes shows it at once (PIN-199). Reads lay the changes the server may not have had yet
 * over what it answered (`changesSince`), so a refresh can't bring the old heart or a deleted recipe back.
 *
 * Memory only: it goes with the tab, and a reload starts fresh.
 */
import type { Recipe } from "@shared/types/recipe";

export interface LibrarySnapshot {
  /** Whose recipes, in which language, in pages of what size (`libraryKey`). Another key starts fresh. */
  key: string;
  recipes: Recipe[];
  /** How many recipes the account has, or how many are loaded once the whole library is. */
  total: number;
  /** How many rows have come from the server: the next page starts here. */
  loaded: number;
}

let snapshot: LibrarySnapshot | null = null;

/** Recipes on a screen, and the counts that go with them. */
type Shown = Pick<LibrarySnapshot, "recipes" | "total" | "loaded">;
export type LibraryChange = (shown: Shown) => Shown;

/** `at`: when the change was made, or saved, on this module's own clock. Infinity while its save is on its way. */
let changes: { at: number; apply: LibraryChange }[] = [];
let clock = 0;
const listeners = new Set<(change: LibraryChange) => void>();

export function libraryKey(userId: string, language: string, pageSize: number): string {
  return `${userId}:${language}:${pageSize}`;
}

export function readLibrary(key: string): LibrarySnapshot | null {
  return snapshot?.key === key ? snapshot : null;
}

/** The account's recipes kept here, whatever the language or page size. Empty when the Library hasn't been open. */
export function cachedRecipes(userId: string): Recipe[] {
  return snapshot?.key.startsWith(`${userId}:`) ? snapshot.recipes : [];
}

export function writeLibrary(next: LibrarySnapshot): void {
  snapshot = next;
}

/** Signed out: nothing of the account stays behind. */
export function forgetLibrary(): void {
  snapshot = null;
  changes = [];
}

/** Calls back with every change made to a recipe, to make on what the screen holds. */
export function onLibraryChange(listener: (change: LibraryChange) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Take this before asking the server for recipes, and give it to `changesSince` with the answer. */
export function libraryClock(): number {
  return clock;
}

/** What the server answered, with the changes it may not have had when it was asked. */
export function changesSince(mark: number, read: Shown): Shown {
  return changes.reduce((shown, change) => (change.at > mark ? change.apply(shown) : shown), read);
}

function make(apply: LibraryChange, at: number) {
  const change = { at, apply };
  // Reads older than the last 50 finished changes aren't worth keeping more for.
  const finished = changes.filter((other) => other.at !== Infinity).slice(-49);
  changes = [...changes.filter((other) => other.at === Infinity || finished.includes(other)), change];
  if (snapshot) snapshot = { ...snapshot, ...apply(snapshot) };
  for (const listener of listeners) listener(apply);
  return change;
}

/**
 * Changes fields of one recipe wherever it shows: the heart, the name. Call `saved` once the server has it, or has
 * refused it: until then every read gets it laid on top.
 */
export function patchLibrary(id: string, patch: Partial<Recipe>): { saved: () => void } {
  const change = make((shown) => {
    if (!shown.recipes.some((recipe) => recipe.id === id)) return shown;
    return { ...shown, recipes: shown.recipes.map((recipe) => (recipe.id === id ? { ...recipe, ...patch } : recipe)) };
  }, Infinity);
  return {
    saved: () => {
      change.at = ++clock;
    },
  };
}

/** Takes a recipe out of the Library while it is being deleted. `putBack` is for when that failed. */
export function removeFromLibrary(id: string): { saved: () => void; putBack: () => void } {
  const index = snapshot?.recipes.findIndex((recipe) => recipe.id === id) ?? -1;
  const recipe = snapshot?.recipes[index];
  const removal = make((shown) => {
    const recipes = shown.recipes.filter((other) => other.id !== id);
    if (recipes.length === shown.recipes.length) return shown;
    return { recipes, total: Math.max(0, shown.total - 1), loaded: Math.max(0, shown.loaded - 1) };
  }, Infinity);
  return {
    saved: () => {
      removal.at = ++clock;
    },
    putBack: () => {
      // Signed out meanwhile: nothing of that account comes back.
      if (!changes.includes(removal)) return;
      changes = changes.filter((change) => change !== removal);
      if (!recipe) return;
      make((shown) => {
        if (shown.recipes.some((other) => other.id === id)) return shown;
        return { recipes: shown.recipes.toSpliced(index, 0, recipe), total: shown.total + 1, loaded: shown.loaded + 1 };
      }, ++clock);
    },
  };
}
