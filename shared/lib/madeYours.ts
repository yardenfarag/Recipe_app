/**
 * "Made yours": what Pinch did to fit a recipe to this cook, in the order the recipe page lists it. Both apps show it
 * under the title, so the Library never reads as a pile of links.
 *
 * It only says what is true on screen now. It never says a recipe is safe or free of an allergen: the avoid list can
 * miss one (avoidList.ts).
 */
import type { TFunction } from 'i18next';

import { findAvoidMatches, type AvoidHit } from './avoidList';
import { inPhrase, pairIngredients, sameIngredient, type IngredientSwap } from './ingredientSwaps';
import { resolveRecipeSourceLanguage } from './recipeSourceLanguage';
import { keptOriginalLanguage } from './keptOriginal';
import type { MeasurementSystem } from './convertMeasurement';
import type { KitchenDietKey, KitchenProfile, KitchenTweak } from './kitchenProfile';
import { tweakFoodFor, tweaksFor } from './noteTweaks';
import { isFormOf, pantryMatcher } from './pantry';
import { isPetTreat } from './petTreats';
import type { Ingredient, Recipe } from '../types/recipe';

/** Why an ingredient changed. `diet` is a diet key, the others name a food. */
export type SwapReason =
  | { kind: 'diet'; diet: KitchenDietKey }
  | { kind: 'allergy' | 'dislike'; hit: Pick<AvoidHit, 'item' | 'allergen'> };

/** One ingredient that became another, and why. The reason is for this cook only: a shared recipe never has it. */
export type Swap = IngredientSwap & { because: SwapReason | null };

export type MadeYoursItem =
  | { kind: 'servings'; count: number }
  | { kind: 'swaps'; swaps: Swap[] }
  /** Adapted, but what changed can't be listed (another language, or only the steps). */
  | { kind: 'adapted' }
  /** Changed to what the cook's own note says (PIN-237). */
  | { kind: 'note' }
  | { kind: 'tweak'; tweak: KitchenTweak }
  | { kind: 'units'; system: MeasurementSystem }
  | { kind: 'pantry'; have: number; total: number; missing: string[] };

/** What these diets never contain, as avoid-list keys, so a swap can say which diet it was for. */
const DIET_AVOIDS: Partial<Record<KitchenDietKey, KitchenProfile['allergies']>> = {
  dairy_free: ['milk'],
  gluten_free: ['gluten'],
  vegan: ['milk', 'eggs', 'fish', 'shellfish', 'meat'],
  vegetarian: ['fish', 'shellfish', 'meat'],
  pescatarian: ['meat'],
  paleo: ['milk', 'gluten'],
  kosher: ['shellfish'],
};

/** Each ingredient once: a recipe in parts lists butter for the dough and again for the sauce. */
function onceEach(ingredients: Ingredient[]): Ingredient[] {
  return ingredients.filter((ingredient, index) => !ingredients.slice(0, index).some((other) => sameIngredient(other.name, ingredient.name)));
}

function reasonFor(name: string, profile: KitchenProfile): SwapReason | null {
  const { allergies, dislikes } = findAvoidMatches([name], profile);
  if (allergies[0]) return { kind: 'allergy', hit: allergies[0] };
  if (dislikes[0]) return { kind: 'dislike', hit: dislikes[0] };
  const diet = profile.diets.find(
    (key) => findAvoidMatches([name], { allergies: DIET_AVOIDS[key] ?? [], otherAllergies: [], dislikes: [] }).allergies.length > 0,
  );
  return diet ? { kind: 'diet', diet } : null;
}

/** Which ingredients became which (pairIngredients), each with the reason this cook has for it. */
export function pairSwaps(before: Ingredient[], after: Ingredient[], profile: KitchenProfile): Swap[] {
  return pairIngredients(before, after).map((swap) => ({ ...swap, because: reasonFor(swap.from, profile) }));
}

/** The swaps a kept original shows, or [] when it is in another language than the recipe is now. */
export function swapsSinceOriginal(
  recipe: Pick<Recipe, 'title' | 'ingredients' | 'instructions' | 'source_language' | 'kitchen_original'>,
  profile: KitchenProfile,
): Swap[] {
  const original = recipe.kitchen_original;
  if (!original) return [];
  if (keptOriginalLanguage(original, recipe.source_language) !== resolveRecipeSourceLanguage(recipe)) return [];
  return pairSwaps(original.ingredients, recipe.ingredients, profile);
}

export type MadeYoursInput = {
  /** The ingredients on screen (in the reader's language). */
  ingredients: Ingredient[];
  /** The recipe's own serving count, and the one on screen. */
  ownServings: number;
  servings: number;
  /** Adapted to this kitchen (kitchen_adapted_summary), and the swaps when they are known. */
  adapted: boolean;
  swaps: Swap[];
  /** The latest change came from the cook's note (kitchen_original.from_note). */
  fromNote?: boolean;
  profile: KitchenProfile;
  system: MeasurementSystem;
  /** What's at home (pantryHomeNames). Empty when they never said. */
  homeNames: string[];
};

/** The strip's items, most personal first. Empty when nothing was fitted to this cook. */
export function madeYours(input: MadeYoursInput): MadeYoursItem[] {
  const names = input.ingredients.map((ingredient) => ingredient.name);
  const items: MadeYoursItem[] = [];
  if (input.servings !== input.ownServings) items.push({ kind: 'servings', count: input.servings });
  if (input.adapted) items.push(input.swaps.length > 0 ? { kind: 'swaps', swaps: input.swaps } : { kind: input.fromNote ? 'note' : 'adapted' });
  for (const tweak of tweaksFor(input.profile, names).slice(0, 2)) items.push({ kind: 'tweak', tweak });
  if (input.homeNames.length > 0) {
    const match = pantryMatcher(input.homeNames)({ ingredients: onceEach(input.ingredients) });
    if (match.have > 0) items.push({ kind: 'pantry', ...match });
  }
  // Grams or spoons is a setting for every recipe: worth saying next to something else, not by itself.
  if (items.length > 0) items.splice(items[0].kind === 'servings' ? 1 : items.length, 0, { kind: 'units', system: input.system });
  return items;
}

type Adaptable = Pick<Recipe, 'ingredients' | 'diets' | 'kitchen_adapted_summary' | 'extraction_source' | 'extraction_status' | 'treat_for'>;

type Offer = { profile: KitchenProfile; recipe: Adaptable; justSaved: boolean };

/**
 * Not one adapted already, a guessed recipe, which is already Pinch's own, or one that still misses parts. Nor a treat
 * for a pet: the cook's diet is not the dog's, and a swap could put in something that is bad for it.
 */
function canBeAdapted(recipe: Adaptable): boolean {
  if (recipe.kitchen_adapted_summary || recipe.extraction_source === 'invented' || isPetTreat(recipe)) return false;
  return recipe.extraction_status !== 'partial' && recipe.ingredients.length > 0;
}

/** "Healthier" is a wish, not something a recipe is checked against. */
const checkedDiets = (profile: KitchenProfile) => profile.diets.filter((diet) => diet !== 'healthier');

/** It was checked, and doesn't fit one of the cook's diets. */
function missesDiet(profile: KitchenProfile, recipe: Adaptable): boolean {
  return recipe.diets != null && checkedDiets(profile).some((diet) => !recipe.diets?.includes(diet));
}

function hasAvoided(profile: KitchenProfile, names: string[]): boolean {
  const { allergies, dislikes } = findAvoidMatches(names, profile);
  return allergies.length > 0 || dislikes.length > 0;
}

/** It has a food the cook always swaps. One that already is what they swap it for doesn't count: "oil" → "olive oil". */
function hasSwappedFood(profile: KitchenProfile, names: string[]): boolean {
  return profile.alwaysSwap.some(({ from, to }) => names.some((name) => isFormOf(from, name) && !isFormOf(to, name)));
}

/**
 * Whether "Make every recipe mine" has something to do on a recipe saved from the Hub (PIN-233): it was checked and
 * misses one of the cook's diets, or has a food they avoid or always swap. One that fits is left as posted, with no AI
 * call. Servings, units and "less garlic" alone don't call for one: the first two need no AI, the last is a nudge.
 *
 * `alsoNamed`: the ingredients in the cook's own language, for a food they typed themselves.
 */
export function needsFitting(profile: KitchenProfile, recipe: Adaptable, alsoNamed: string[] = []): boolean {
  if (!canBeAdapted(recipe)) return false;
  const names = [...recipe.ingredients.map((ingredient) => ingredient.name), ...alsoNamed];
  return missesDiet(profile, recipe) || hasAvoided(profile, names) || hasSwappedFood(profile, names);
}

/**
 * Whether to offer "Make it mine": the recipe isn't adapted, and one of the cook's diets may call for it.
 * - It was checked and doesn't fit one of them, or
 * - it was just saved, so the check hasn't run yet, or
 * - every recipe should be theirs, it has a food they always swap, and fitting it didn't work (PIN-233).
 * Not when it has a food from their avoid list: that notice has its own button, "Make it without these".
 */
export function offersMakeItMine({ profile, recipe, justSaved }: Offer): boolean {
  const names = recipe.ingredients.map((ingredient) => ingredient.name);
  if (!canBeAdapted(recipe) || hasAvoided(profile, names)) return false;
  if (profile.autoApplyOnExtract && hasSwappedFood(profile, names)) return true;
  if (checkedDiets(profile).length === 0) return false;
  return recipe.diets ? missesDiet(profile, recipe) : justSaved;
}

// ── Words ────────────────────────────────────────────────────────────────────

/** "less garlic", in the app language also when it was saved in another. */
export function tweakText({ kind, food }: KitchenTweak, t: TFunction): string {
  const key = tweakFoodFor(food);
  return t(`madeYours.${kind}`, { food: key ? t(`avoid.tweakFoods.${key}`) : food });
}

/** One item as a few words that can sit in a line: "for 2", "coconut milk instead of cream". */
export function madeYoursText(item: MadeYoursItem, t: TFunction): string {
  switch (item.kind) {
    case 'servings':
      return t('madeYours.servings', { n: item.count });
    case 'units':
      return t(item.system === 'metric' ? 'madeYours.unitsMetric' : 'madeYours.unitsOriginal');
    case 'adapted':
      return t('madeYours.adapted');
    case 'note':
      return t('madeYours.fromNote');
    case 'tweak':
      return tweakText(item.tweak, t);
    case 'pantry':
      return t('madeYours.pantry', { have: item.have, total: item.total });
    case 'swaps': {
      const [swap] = item.swaps;
      if (item.swaps.length > 1) return t('madeYours.swaps', { count: item.swaps.length });
      return swap.to
        ? t('madeYours.swap', { from: inPhrase(swap.from), to: inPhrase(swap.to) })
        : t('madeYours.without', { from: inPhrase(swap.from) });
    }
  }
}

/** The strip's line: "For 2 · in grams · 2 swaps · you have 6 of 9". */
export function madeYoursLine(items: MadeYoursItem[], t: TFunction): string {
  const line = items.map((item) => madeYoursText(item, t)).join(' · ');
  return line.charAt(0).toLocaleUpperCase() + line.slice(1);
}

/** "Because you chose dairy-free", "Because you avoid cilantro". */
export function swapReasonText(reason: SwapReason, t: TFunction): string {
  if (reason.kind === 'diet') {
    return t('madeYours.becauseDiet', { diet: inPhrase(t(`recipe.variants.${reason.diet}.label`)) });
  }
  const what = reason.hit.allergen ? t(`avoid.allergens.${reason.hit.allergen}`) : reason.hit.item;
  return t('madeYours.becauseAvoid', { what: inPhrase(what) });
}

/** A swap as one sentence, for a screen reader: "Heavy cream becomes coconut milk. Because you chose dairy-free". */
export function swapSpoken(swap: Pick<Swap, 'from' | 'to' | 'because'>, t: TFunction): string {
  const change = swap.to ? t('madeYours.becomes', { from: swap.from, to: inPhrase(swap.to) }) : `${swap.from}: ${t('madeYours.leftOut')}`;
  return swap.because ? `${change}. ${swapReasonText(swap.because, t)}` : change;
}
