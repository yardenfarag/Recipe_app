import type { CanonicalRecipeText } from '../cachedTranslation';
import { isRecipeLanguageCode } from '../recipeLanguages';
import { resolveRecipeSourceLanguage } from '../recipeSourceLanguage';
import { fetchRecipeTranslationsForLanguage } from '../supabase/recipeTranslations';
import type { RecipeTranslationContent } from '../../types/recipe';

const POLL_MS = 2_000;
/** How long after its save a recipe may hold up "All done". Most translations are there within 20 seconds. */
export const HOLD_MS = 30_000;
/** After this a translation isn't coming (it failed, say). Opening the recipe translates it. */
export const GIVE_UP_MS = 120_000;

export type TranslationWatch<T> = {
  /** A recipe just saved. One already written in the app language isn't waited for. */
  add: (recipe: T) => void;
  /** Whether a recipe is still worth waiting for. */
  holding: () => boolean;
  /**
   * Resolves once every added recipe is translated, or has had HOLD_MS to be, or `signal` aborts. Later ones are
   * still watched for and reported.
   */
  settled: (signal?: AbortSignal) => Promise<void>;
};

/**
 * Brings the translations of a batch import to the Library (PIN-218). The server translates each recipe after it has
 * answered the import (extract-recipe, or transform-recipe when the cook's kitchen changed it), so a recipe is saved
 * some seconds before it can be shown in the app language, and nothing opens it to notice. This asks for the missing
 * ones every two seconds, beside the import, and reports each as it lands. It never translates anything itself.
 */
export function watchTranslations<T extends CanonicalRecipeText & { id: string }>({
  language,
  onTranslated,
}: {
  language: string;
  /** The server has this recipe in the app language: show it in the Library. */
  onTranslated: (recipe: T, content: RecipeTranslationContent) => void;
}): TranslationWatch<T> {
  const pending = new Map<string, { recipe: T; savedAt: number }>();
  let waiters: (() => void)[] = [];
  let polling = false;

  const holding = () => [...pending.values()].some(({ savedAt }) => Date.now() - savedAt < HOLD_MS);
  const release = () => {
    if (holding()) return;
    for (const done of waiters) done();
    waiters = [];
  };

  const poll = async () => {
    polling = true;
    while (pending.size > 0) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      let found: Record<string, RecipeTranslationContent> = {};
      try {
        found = await fetchRecipeTranslationsForLanguage(language, [...pending.keys()]);
      } catch {
        // No connection for a moment: the next round asks again.
      }
      for (const [id, { recipe, savedAt }] of [...pending]) {
        const content = found[id];
        if (content) {
          pending.delete(id);
          try {
            onTranslated(recipe, content);
          } catch (error) {
            // The server has it, so the Library's next read shows it.
            console.warn('[whatsapp-import] showing a translation failed', error);
          }
        } else if (Date.now() - savedAt >= GIVE_UP_MS) {
          pending.delete(id);
        }
      }
      release();
    }
    polling = false;
  };

  return {
    add: (recipe) => {
      if (!isRecipeLanguageCode(language) || resolveRecipeSourceLanguage(recipe) === language) return;
      pending.set(recipe.id, { recipe, savedAt: Date.now() });
      if (!polling) void poll();
    },
    holding,
    settled: (signal) =>
      new Promise((resolve) => {
        if (signal?.aborted || !holding()) {
          resolve();
          return;
        }
        waiters.push(resolve);
        signal?.addEventListener('abort', () => resolve(), { once: true });
      }),
  };
}
