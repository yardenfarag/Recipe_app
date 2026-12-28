/**
 * What a recipe says to the search: the text its search vector is made from (PIN-116, ADR 051). The eval compared the
 * three versions below and picked `steps`.
 */

export type SearchableRecipe = {
  title: string;
  ingredients: { name: string }[];
  instructions?: { text: string }[];
  tags?: string[] | null;
};

export type SearchTextShape = 'ingredients' | 'tags' | 'steps';

/** Long recipes are cut here. About 1,500 tokens in English and 3,000 in Hebrew, inside every model's limit. */
const MAX_CHARS = 6000;

const joined = (words: string[]) => [...new Set(words.map((word) => word.trim()).filter(Boolean))].join(', ');

/**
 * `ingredients`: the title and the ingredient names. `tags`: those and the tags. `steps`: those and the steps.
 * Amounts are left out: nobody searches for "200 g", and they push the food apart.
 */
export function recipeSearchText(recipe: SearchableRecipe, shape: SearchTextShape): string {
  const lines = [recipe.title.trim(), joined(recipe.ingredients.map((item) => item.name))];
  if (shape !== 'ingredients') lines.push(joined((recipe.tags ?? []).map((tag) => tag.replaceAll('-', ' '))));
  if (shape === 'steps') lines.push((recipe.instructions ?? []).map((step) => step.text.trim()).join(' '));
  return lines.filter(Boolean).join('\n').slice(0, MAX_CHARS);
}
