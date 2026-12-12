import type { Recipe } from '../types/recipe';

type Pictured = Pick<Recipe, 'image_url' | 'image_generated' | 'cook_photo_url' | 'cook_photo_is_cover'>;

export type RecipeCover = {
  url: string | undefined;
  /** A picture Pinch drew: the apps mark it "AI image". */
  generated: boolean;
  /** The cook's own photo. */
  own: boolean;
};

/**
 * The picture to show for a recipe in its owner's apps (PIN-193): the cook's own photo when they use it as the cover,
 * else the recipe's. Read this instead of `image_url` wherever a saved recipe's picture is shown.
 *
 * `preferOwn`: the cook's photo whenever there is one, cover or not (the Library's "Cooked" filter).
 */
export function recipeCover(recipe: Pictured, { preferOwn = false }: { preferOwn?: boolean } = {}): RecipeCover {
  if (recipe.cook_photo_url && (preferOwn || recipe.cook_photo_is_cover)) {
    return { url: recipe.cook_photo_url, generated: false, own: true };
  }
  return { url: recipe.image_url || undefined, generated: Boolean(recipe.image_url && recipe.image_generated), own: false };
}
