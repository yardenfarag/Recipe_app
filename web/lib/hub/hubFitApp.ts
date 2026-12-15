import { setHubFitApp } from "@shared/lib/hubFit";

import i18n from "@/lib/i18n";
import { patchLibrary } from "@/lib/library/libraryCache";
import { kitchenMemory } from "@/lib/settings/kitchenMemory";

/**
 * What fitting Hub recipes to the cook needs from this app (shared/lib/hubFit.ts). Import this file wherever a Hub
 * recipe is saved.
 */
setHubFitApp({
  language: () => i18n.language,
  kitchen: (userId) => kitchenMemory(userId).read(),
  saved: (_userId, recipe) => {
    // The text and what goes with it, in the Library and on the open page. A heart or tags being saved stay theirs.
    patchLibrary(recipe.id, {
      title: recipe.title,
      display_title: recipe.title,
      translations: undefined,
      servings: recipe.servings,
      ingredients: recipe.ingredients,
      instructions: recipe.instructions,
      calories: recipe.calories,
      nutrition: recipe.nutrition,
      appliances: recipe.appliances,
      source_language: recipe.source_language,
      diets: recipe.diets,
      check_notes: recipe.check_notes,
      own_version: recipe.own_version,
      kitchen_adapted_summary: recipe.kitchen_adapted_summary,
      kitchen_original: recipe.kitchen_original,
    }).saved();
  },
});
