/**
 * The sender's own version of a shared recipe, as both apps show it: to the friend who opens the link, and to the cook
 * before they share it (PIN-238, ADR 042). The Edge Function works the swaps out; nothing here says why one was made.
 */
import type { TFunction } from 'i18next';

import { inPhrase, type IngredientSwap } from './ingredientSwaps';
import { cleanShareName } from './shareName';

export type SharedVersion = {
  /** What changed. Empty when the sender hid it, or when it can't be listed. */
  swaps: IngredientSwap[];
  /** The sender's first name, when they turned it on. */
  name?: string;
};

/** What the cook lets a link show about their own version. */
export type ShareChoice = { swaps: boolean; name: string | null };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Swaps from the server, without anything that isn't one. */
export function readSwaps(value: unknown): IngredientSwap[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).flatMap(({ from, to }) =>
    typeof from === 'string' && from.trim() ? [{ from, to: typeof to === 'string' && to.trim() ? to : null }] : [],
  );
}

/** `version` in the answer to a share link. Null: the recipe wasn't changed, or the link is from before this. */
export function readSharedVersion(value: unknown): SharedVersion | null {
  if (!isRecord(value)) return null;
  const name = cleanShareName(value.name);
  return { swaps: readSwaps(value.swaps), ...(name ? { name } : {}) };
}

/** The cook's own words inside ours, so a Hebrew name in an English line (or the other way) keeps its place. */
const isolated = (text: string) => `\u2068${text}\u2069`;

/** "Dana’s version", or "A cook’s own version" without a name. */
export function sharedVersionTitle(version: Pick<SharedVersion, 'name'>, t: TFunction): string {
  return version.name ? t('recipe.shareVersion.titleNamed', { name: isolated(version.name) }) : t('recipe.shareVersion.title');
}

/** "coconut milk instead of heavy cream", "no mushrooms". */
export function sharedSwapText({ from, to }: IngredientSwap, t: TFunction): string {
  const was = isolated(inPhrase(from));
  return to ? t('madeYours.swap', { from: was, to: isolated(inPhrase(to)) }) : t('madeYours.without', { from: was });
}
