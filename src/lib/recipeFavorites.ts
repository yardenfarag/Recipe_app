import { Recipe } from '@shared/types/recipe';

/** Coerce DB null/undefined to a strict boolean for favorite UI. */
export function normalizeRecipeFavorite(recipe: Recipe): Recipe {
  return { ...recipe, is_favorite: recipe.is_favorite === true };
}

export function normalizeRecipes(recipes: Recipe[]): Recipe[] {
  return recipes.map(normalizeRecipeFavorite);
}
