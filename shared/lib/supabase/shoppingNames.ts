/** The recipes behind the shopping list, with the translations saved for them: see shopping/recipeNames.ts. */
import { isUuid } from '../newId';
import type { ListRecipe } from '../shopping/recipeNames';
import { supabase } from './client';

/** Ids go in the address, which can only be so long. */
const PER_REQUEST = 80;

/** Only the ones this person may read: another household member's recipes stay theirs. */
export async function fetchListRecipes(ids: string[]): Promise<ListRecipe[]> {
  const wanted = [...new Set(ids)].filter(isUuid);
  const batches = Array.from({ length: Math.ceil(wanted.length / PER_REQUEST) }, (_, index) =>
    wanted.slice(index * PER_REQUEST, (index + 1) * PER_REQUEST),
  );
  const answers = await Promise.all(
    batches.map(async (batch) => {
      const [recipes, translations] = await Promise.all([
        supabase.from('recipes').select('id, title, source_language, ingredients').in('id', batch),
        supabase.from('recipe_translations').select('recipe_id, language_code, title, ingredients').in('recipe_id', batch),
      ]);
      if (recipes.error) throw recipes.error;
      if (translations.error) throw translations.error;
      return ((recipes.data ?? []) as unknown as ListRecipe[]).map((recipe) => ({
        ...recipe,
        translations: Object.fromEntries(
          ((translations.data ?? []) as unknown as { recipe_id: string; language_code: string; title: string; ingredients: ListRecipe['ingredients'] }[])
            .filter((one) => one.recipe_id === recipe.id)
            .map((one) => [one.language_code, { title: one.title, ingredients: one.ingredients }]),
        ),
      }));
    }),
  );
  return answers.flat();
}
