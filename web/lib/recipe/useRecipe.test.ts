import { expect, it } from "vitest";

import type { Recipe } from "@shared/types/recipe";

import { changed } from "@/lib/recipe/useRecipe";

const recipe = (id: string) => ({ id, title: id }) as Recipe;

it("keeps showing its own recipe when a failed delete puts another one back in front of it", () => {
  const putBack = (shown: { recipes: Recipe[]; total: number; loaded: number }) => ({ ...shown, recipes: [recipe("a"), ...shown.recipes] });
  expect(changed(recipe("b"), putBack).id).toBe("b");
});
