import type { AskSource } from '../types/recipe';

/**
 * The web pages an Ask Pinch recipe was written from (PIN-65). On its own, with no imports, so recipeOrigin.ts can use
 * it without an import loop through askPinch.ts.
 */

const MAX_SITE = 100;

/**
 * The sites an Ask recipe was written from, as the recipe stores them (`inspired_by`), or null when it is not an Ask
 * recipe. It comes from the database or the server, so anything that isn't an https link with a site name is dropped.
 */
export function askSources(recipe: { inspired_by?: unknown } | null | undefined): AskSource[] | null {
  const raw = recipe?.inspired_by;
  if (!Array.isArray(raw)) return null;
  const sources: AskSource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { site, url } = item as Record<string, unknown>;
    if (typeof site !== 'string' || typeof url !== 'string' || !/^https:\/\//.test(url)) continue;
    const name = site.trim().slice(0, MAX_SITE);
    if (name) sources.push({ site: name, url });
    if (sources.length >= 3) break;
  }
  return sources;
}

/** An Ask Pinch recipe: it has `inspired_by`, even an empty one. Guess the recipe has none. */
export function recipeIsAsked(recipe: { inspired_by?: unknown } | null | undefined): boolean {
  return askSources(recipe) !== null;
}
