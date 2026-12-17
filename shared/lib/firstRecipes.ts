/**
 * The first-recipes picker after onboarding: popular Hub recipes that fit what the cook told us (diets first, nothing
 * on their allergy or dislike list), to save at least one. Many new accounts never had a link at hand and left with
 * an empty Library (Nov 2026); this gets a recipe into it on day one, with no credit. There is an AI call only for a pick
 * that doesn't fit a cook who asked for every recipe to be made theirs (hubFit.ts, PIN-233). Both apps show it
 * (src/app/first-recipes.tsx, web/components/onboarding/FirstRecipesPicker.tsx).
 */
import { findAvoidMatches, type AvoidList } from './avoidList';
import { hubAvoidOf } from './hubAvoid';
import { saveAllFromHub } from './hubFit';
import type { KitchenProfile } from './kitchenProfile';
import { supabase } from './supabase/client';
import { fetchHubCards } from './supabase/cookingHub';
import type { RecipeCard } from '../types/recipeCard';

/** How many recipes the picker offers. */
export const FIRST_RECIPES_SHOWN = 12;
/** How many it asks for before the Library opens. */
export const FIRST_RECIPES_MIN = 1;
/** How many Hub cards it reads to choose from (allergies can rule out many). */
const CANDIDATES = 60;

function avoidListOf(kitchen: KitchenProfile): AvoidList {
  return { allergies: kitchen.allergies, otherAllergies: kitchen.otherAllergies, dislikes: kitchen.dislikes };
}

function dietMatches(card: RecipeCard, diets: readonly string[]): number {
  if (diets.length === 0 || !card.diets) return 0;
  return card.diets.filter((diet) => diets.includes(diet)).length;
}

/**
 * Picks the cards to offer from Hub cards in popularity order. A card with anything on the avoid list is never
 * offered. With diets, cards that fit all of them come first, then cards that fit some; cards that fit none fill in
 * only when there aren't enough. Each group keeps the Hub's order. Cards without a picture go last.
 */
export function chooseFirstRecipes(
  cards: readonly RecipeCard[],
  kitchen: KitchenProfile,
  count = FIRST_RECIPES_SHOWN,
): RecipeCard[] {
  const avoid = avoidListOf(kitchen);
  const safe = cards.filter((card) => {
    const names = card.ingredients.map((ingredient) => ingredient.name ?? '').filter(Boolean);
    const matches = findAvoidMatches(names, avoid);
    return matches.allergies.length === 0 && matches.dislikes.length === 0;
  });

  const diets = kitchen.diets;
  const rank = (card: RecipeCard): number => {
    const fit = dietMatches(card, diets);
    const dietRank = diets.length === 0 ? 0 : fit === diets.length ? 0 : fit > 0 ? 1 : 2;
    return dietRank * 2 + (card.image_url ? 0 : 1);
  };
  return safe
    .map((card, index) => ({ card, index, rank: rank(card) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, count)
    .map(({ card }) => card);
}

/** True when the card fits every one of the cook's diets, to label it in the picker. */
export function fitsAllDiets(card: RecipeCard, kitchen: KitchenProfile): boolean {
  return kitchen.diets.length > 0 && dietMatches(card, kitchen.diets) === kitchen.diets.length;
}

/** True when the signed-in cook has no saved recipes: only then is the picker shown. */
export async function libraryIsEmpty(): Promise<boolean> {
  const { count, error } = await supabase.from('recipes').select('id', { count: 'exact', head: true });
  if (error) throw error;
  return (count ?? 0) === 0;
}

/**
 * Reads popular Hub cards (the cook's diets first, as the Hub orders them) and picks the ones to offer. A card written
 * in another language than `language` (the app's) has its title in it as `display_title`.
 */
export async function fetchFirstRecipeChoices(kitchen: KitchenProfile, language: string): Promise<RecipeCard[]> {
  const { cards } = await fetchHubCards({
    sort: 'popular',
    diets: kitchen.diets,
    // Cards with the cook's allergies and dislikes come last, so fewer of the candidates are ruled out below.
    avoid: hubAvoidOf(avoidListOf(kitchen)),
    language,
    limit: CANDIDATES,
    includeCount: false,
  });
  return chooseFirstRecipes(cards, kitchen);
}

/** How long the picker waits to learn whether a pick is being made theirs, before it just opens the Library. */
const FITTING_LIMIT_MS = 2_500;

/**
 * Saves the picked cards to the Library. One that fails doesn't stop the rest; the count saved comes back (0 means
 * none went in, and the picker says so). `fitting`: the first pick that is being adapted to this cook, to open now so
 * they see it become theirs; null when they all fit, or the cook wants to be asked.
 */
export async function saveFirstRecipes(
  userId: string,
  cardIds: readonly string[],
): Promise<{ saved: number; failed: number; fitting: string | null }> {
  const { results, fitting } = await saveAllFromHub(userId, cardIds);
  const saved = results.filter((result) => result.status === 'fulfilled').length;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<string[]>((resolve) => {
    timer = setTimeout(() => resolve([]), FITTING_LIMIT_MS);
  });
  const [first] = await Promise.race([fitting.catch(() => []), tooLate]).finally(() => clearTimeout(timer));
  return { saved, failed: results.length - saved, fitting: first ?? null };
}
