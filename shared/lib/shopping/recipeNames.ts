/**
 * What the recipes on the shopping list call their ingredients, in the recipe's own language and in the app's
 * (PIN-257, ADR 057). Taken from the translations already saved with the recipes, so showing the list in Hebrew
 * costs nothing and asks no model.
 */
import type { Ingredient } from '../../types/recipe';
import type { ShoppingListItem } from '../../types/shoppingList';
import { resolveRecipeSourceLanguage } from '../recipeSourceLanguage';
import { normalizeShoppingName } from '../shoppingListMerge';

type Names = Pick<Ingredient, 'name' | 'quantity' | 'unit'>[];

/** A recipe with the translations saved for it, as far as the list needs it. */
export type ListRecipe = {
  id: string;
  title: string;
  ingredients?: Names | null;
  source_language?: string | null;
  translations?: Record<string, { title?: string; ingredients?: Names | null }> | null;
};

export type NameIn = { language: string; name: string };
type Known = { title: string; rows: { own: NameIn; shown: NameIn | null }[]; byName: Map<string, number> };

export type RecipeNames = {
  /** The recipe's title in the app's language, if the recipe is known here. */
  titleOf: (recipeId: string) => string | null;
  /**
   * The ingredient a line came from: `own` as the recipe writes it, `shown` in the app's language when a translation
   * is saved. `null`: a recipe was found and has no such ingredient, so the cook wrote this name. `undefined`: not
   * known here (someone else's recipe, or a deleted one).
   */
  find: (item: Pick<ShoppingListItem, 'name' | 'sourceRecipeIds'>) => { own: NameIn; shown: NameIn | null } | null | undefined;
};

export const NO_RECIPE_NAMES: RecipeNames = { titleOf: () => null, find: () => undefined };

/** Row for row the same ingredients: otherwise the recipe changed after it was translated, and nothing is certain. */
function linesUp(own: Names, translated: Names | null | undefined): translated is Names {
  return (
    Array.isArray(translated) &&
    translated.length === own.length &&
    translated.every((row, index) => Boolean(row?.name?.trim()) && (row.quantity ?? 0) === (own[index].quantity ?? 0))
  );
}

function know(recipe: ListRecipe, language: string): Known {
  const own = recipe.ingredients ?? [];
  const source = resolveRecipeSourceLanguage({
    title: recipe.title,
    ingredients: own as Ingredient[],
    instructions: [],
    source_language: recipe.source_language,
  });
  const translations = Object.entries(recipe.translations ?? {}).filter(([, one]) => linesUp(own, one?.ingredients));
  const shown = source === language ? undefined : translations.find(([code]) => code === language)?.[1];
  const byName = new Map<string, number>();
  const remember = (rows: Names) =>
    rows.forEach((row, index) => {
      const key = normalizeShoppingName(row.name ?? '');
      if (key && !byName.has(key)) byName.set(key, index);
    });
  // Lines are saved under the name that was on screen: the recipe's own, or a translation's.
  remember(own);
  for (const [, translation] of translations) remember(translation.ingredients!);
  return {
    title: recipe.translations?.[language]?.title?.trim() || recipe.title,
    rows: own.map((row, index) => ({
      own: { language: source, name: row.name ?? '' },
      shown: shown ? { language, name: shown.ingredients![index].name } : null,
    })),
    byName,
  };
}

export function recipeNames(recipes: ListRecipe[], language: string): RecipeNames {
  const known = new Map(recipes.map((recipe) => [recipe.id, know(recipe, language)]));
  return {
    titleOf: (id) => known.get(id)?.title ?? null,
    find(item) {
      const key = normalizeShoppingName(item.name);
      const sources = (item.sourceRecipeIds ?? []).map((id) => known.get(id));
      for (const recipe of sources) {
        const index = recipe?.byName.get(key);
        if (recipe && index !== undefined) return recipe.rows[index];
      }
      return sources.length > 0 && sources.every(Boolean) ? null : undefined;
    },
  };
}
