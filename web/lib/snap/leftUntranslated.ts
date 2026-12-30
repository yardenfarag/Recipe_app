/**
 * Recipes a Snap just opened in their own language because translating them failed during its wait (PIN-252). Their
 * page doesn't translate on opening then: the cook has waited once and was told. The Translate button still does.
 *
 * Kept in memory for a minute, which covers the page opening. After that the recipe translates on opening as any
 * other does.
 */
const KEPT_MS = 60_000;

const left = new Map<string, number>();

export function markLeftUntranslated(recipeId: string, language: string): void {
  left.set(`${recipeId}:${language}`, Date.now());
}

export function wasLeftUntranslated(recipeId: string, language: string): boolean {
  const at = left.get(`${recipeId}:${language}`);
  return at !== undefined && Date.now() - at < KEPT_MS;
}

/** For tests. */
export function forgetLeftUntranslated(): void {
  left.clear();
}
