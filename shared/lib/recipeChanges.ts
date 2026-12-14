/**
 * What a tap can do to a saved recipe from a card or its page, the same in both apps (PIN-199). Each shows at once,
 * wherever the recipe is on screen, and is put back if saving fails; the promise then rejects, for the screen to say so.
 */
import { createLatestValueSaver } from './latestValue';
import { withSaveLimit } from './saveLimit';
import { deleteRecipe, dismissRecipeNotes, renameRecipe, setRecipeFavorite, setRecipeTags } from './supabase/recipes';
import { upsertRecipeTranslation } from './supabase/recipeTranslations';
import type { Recipe } from '../types/recipe';

type Translations = Recipe['translations'];

/** The app's own copy of the recipes, which its screens show. */
export type RecipesOnScreen = {
  /** Lays a change over a recipe. Reads keep getting it on top until `saved` is called (or the save was refused). */
  patch: (id: string, patch: Partial<Recipe>) => { saved: () => void };
  /** Takes a recipe out while it is being deleted. `putBack` is for when that failed. */
  remove: (id: string) => { saved: () => void; putBack: () => void };
};

export type RecipeSaves = {
  favorite: (id: string, favorite: boolean) => Promise<unknown>;
  rename: (id: string, name: string, translations: Translations) => Promise<unknown>;
  tags: (id: string, tags: string[]) => Promise<unknown>;
  dismissNotes: (id: string) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
};

export const serverSaves: RecipeSaves = {
  favorite: setRecipeFavorite,
  rename: async (id, name, translations) => {
    await renameRecipe(id, name);
    await Promise.all(Object.entries(translations ?? {}).map(([code, content]) => upsertRecipeTranslation(id, code, content)));
  },
  tags: setRecipeTags,
  dismissNotes: dismissRecipeNotes,
  remove: deleteRecipe,
};

export type RecipeChanges = ReturnType<typeof createRecipeChanges>;

/** `saves` is where they are kept: the server, unless the phone keeps a guest's recipes itself. */
export function createRecipeChanges(onScreen: RecipesOnScreen, saves: RecipeSaves = serverSaves) {
  const saveLatest = createLatestValueSaver();

  async function change(id: string, field: string, from: Partial<Recipe>, to: Partial<Recipe>, save: () => Promise<unknown>) {
    const shown: { saved: () => void }[] = [];
    try {
      await saveLatest(`${field}:${id}`, { from, to, show: (patch) => shown.push(onScreen.patch(id, patch)), save });
    } finally {
      for (const patch of shown) patch.saved();
    }
  }

  return {
    toggleFavorite(recipe: Recipe): Promise<void> {
      const was = recipe.is_favorite === true;
      return change(recipe.id, 'heart', { is_favorite: was }, { is_favorite: !was }, () => saves.favorite(recipe.id, !was));
    },

    rename(recipe: Recipe, name: string): Promise<void> {
      // A translated copy keeps the old title unless it is renamed too.
      const translations: Translations =
        recipe.translations &&
        Object.fromEntries(Object.entries(recipe.translations).map(([code, content]) => [code, { ...content, title: name }]));
      return change(
        recipe.id,
        'name',
        { title: recipe.title, display_title: recipe.display_title, translations: recipe.translations },
        { title: name, display_title: name, translations },
        () => saves.rename(recipe.id, name, translations),
      );
    },

    /** `tags`: the ones to keep, normalized. `queue` runs the save after the page's earlier ones. */
    tag(recipe: Pick<Recipe, 'id' | 'tags' | 'locked_fields'>, tags: string[], queue = (save: () => Promise<unknown>) => save()): Promise<void> {
      // Tags set by hand are locked (ADR 018), as setRecipeTags saves them.
      const locked = recipe.locked_fields ?? [];
      return change(
        recipe.id,
        'tags',
        { tags: recipe.tags, locked_fields: recipe.locked_fields },
        { tags, locked_fields: locked.includes('tags') ? locked : [...locked, 'tags'] },
        () => queue(() => saves.tags(recipe.id, tags)),
      );
    },

    /** The notes on what looks wrong (PIN-231), read and put away. */
    dismissNotes(recipe: Pick<Recipe, 'id' | 'check_notes'>): Promise<void> {
      return change(recipe.id, 'notes', { check_notes: recipe.check_notes }, { check_notes: [] }, () => saves.dismissNotes(recipe.id));
    },

    async remove(id: string): Promise<void> {
      const removal = onScreen.remove(id);
      try {
        await withSaveLimit(() => saves.remove(id));
        removal.saved();
      } catch (err) {
        removal.putBack();
        throw err;
      }
    },
  };
}
