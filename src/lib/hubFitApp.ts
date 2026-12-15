import i18n from '@/i18n/config';
import { knownKitchen } from '@/hooks/useKitchenProfile';
import { rememberRecipe } from '@/lib/recipeCache';
import { setHubFitApp } from '@shared/lib/hubFit';

/** What fitting Hub recipes to the cook needs from this app (shared/lib/hubFit.ts). The root layout imports it. */
setHubFitApp({
  language: () => i18n.language,
  kitchen: knownKitchen,
  saved: (userId, recipe) => rememberRecipe(userId, recipe),
});
