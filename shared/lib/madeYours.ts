/**
 * "Made yours": what Pinch did to fit a recipe to this cook, in the order the recipe page lists it. Both apps show it
 * under the title, so the Library never reads as a pile of links.
 *
 * It only says what is true on screen now. It never says a recipe is safe or free of an allergen: the avoid list can
 * miss one (avoidList.ts).
 */
import type { TFunction } from 'i18next';

import { findAvoidMatches, type AvoidHit } from './avoidList';
import { groupByHeading, ingredientHeadings } from './ingredientParts';
import { resolveRecipeSourceLanguage } from './recipeSourceLanguage';
import { keptOriginalLanguage } from './keptOriginal';
import type { MeasurementSystem } from './convertMeasurement';
import type { KitchenDietKey, KitchenProfile, KitchenTweak } from './kitchenProfile';
import { tweaksFor } from './noteTweaks';
import { foodWords, isFormOf, pantryMatcher } from './pantry';
import { ingredientKey } from './remixDiff';
import type { Ingredient, Recipe } from '../types/recipe';

/** Why an ingredient changed. `diet` is a diet key, the others name a food. */
export type SwapReason =
  | { kind: 'diet'; diet: KitchenDietKey }
  | { kind: 'allergy' | 'dislike'; hit: Pick<AvoidHit, 'item' | 'allergen'> };

/** One ingredient that became another. `to` null: it was left out. */
export type Swap = { from: string; to: string | null; because: SwapReason | null };

export type MadeYoursItem =
  | { kind: 'servings'; count: number }
  | { kind: 'swaps'; swaps: Swap[] }
  /** Adapted, but what changed can't be listed (another language, or only the steps). */
  | { kind: 'adapted' }
  | { kind: 'tweak'; tweak: KitchenTweak }
  | { kind: 'units'; system: MeasurementSystem }
  | { kind: 'pantry'; have: number; total: number; missing: string[] };

/** What these diets never contain, as avoid-list keys, so a swap can say which diet it was for. */
const DIET_AVOIDS: Partial<Record<KitchenDietKey, KitchenProfile['allergies']>> = {
  dairy_free: ['milk'],
  gluten_free: ['gluten'],
  vegan: ['milk', 'eggs', 'fish', 'shellfish'],
  vegetarian: ['fish', 'shellfish'],
  paleo: ['milk', 'gluten'],
  kosher: ['shellfish'],
};

/** Words about how an ingredient is cut or bought: a rename that only adds one is not a swap. */
const PREPARATION = new Set([
  'fresh', 'freshly', 'chopped', 'minced', 'diced', 'sliced', 'grated', 'ground', 'large', 'small', 'medium', 'finely',
  'roughly', 'peeled', 'crushed', 'optional', 'to', 'taste', 'for', 'serving', 'garnish', 'room', 'temperature', 'melted',
  'softened', 'and', 'or', 'of', 'about',
]);

const plain = (name: string) => foodWords(name).filter((word) => !PREPARATION.has(word)).sort().join(' ');

function sameIngredient(a: string, b: string): boolean {
  return ingredientKey(a) === ingredientKey(b) || (plain(a) !== '' && plain(a) === plain(b));
}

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

/**
 * Which ingredients became which. Adapting keeps the list's order, so between two ingredients that stayed, the first
 * one gone goes with the first one new ("cream" → "coconut milk"). Extra new ones are not listed: they are additions,
 * not something the cook has to unlearn.
 *
 * A recipe in parts is compared part by part, since butter may go from the sauce and stay in the dough. The same swap
 * in two parts is listed once.
 */
export function pairSwaps(before: Ingredient[], after: Ingredient[], profile: KitchenProfile): Swap[] {
  const partsOf = (list: Ingredient[]) => groupByHeading(list, ingredientHeadings(list));
  const oldParts = partsOf(before);
  const newParts = partsOf(after);
  const sameParts =
    oldParts.length > 1 &&
    oldParts.length === newParts.length &&
    oldParts.every(({ heading }, index) => ingredientKey(heading ?? '') === ingredientKey(newParts[index].heading ?? ''));
  // Put under headings since: pairing goes by place, so it only holds when the rows kept their order.
  if (!sameParts && oldParts.length !== newParts.length && !keptOrder(before, after)) return [];
  if (!sameParts) return pairInOrder(before, after, (name) => after.some((other) => sameIngredient(other.name, name)), profile);

  const count = (list: Ingredient[], name: string) => list.filter((other) => sameIngredient(other.name, name)).length;
  const moved = (name: string) => count(after, name) >= count(before, name);
  const all = oldParts.flatMap(({ rows }, index) =>
    pairInOrder(rows.map(({ row }) => row), newParts[index].rows.map(({ row }) => row), moved, profile),
  );
  const same = (a: string | null, b: string | null) => a === b || (a !== null && b !== null && sameIngredient(a, b));
  return all.filter((swap, index) => !all.slice(0, index).some((other) => same(other.from, swap.from) && same(other.to, swap.to)));
}

/** Whether the ingredients both lists have come in the same order. */
function keptOrder(before: Ingredient[], after: Ingredient[]): boolean {
  const kept = (list: Ingredient[], other: Ingredient[]) =>
    list.filter(({ name }) => other.some((ingredient) => sameIngredient(ingredient.name, name)));
  const old = kept(before, after);
  const now = kept(after, before);
  return old.length === now.length && old.every(({ name }, index) => sameIngredient(name, now[index].name));
}

function pairInOrder(before: Ingredient[], after: Ingredient[], moved: (name: string) => boolean, profile: KitchenProfile): Swap[] {
  const swaps: Swap[] = [];
  let gone: string[] = [];
  let next = 0;
  const flush = (added: string[]) => {
    gone.forEach((from, index) => swaps.push({ from, to: added[index] ?? null, because: reasonFor(from, profile) }));
    gone = [];
  };
  for (const { name } of before) {
    const at = after.findIndex((ingredient, index) => index >= next && sameIngredient(ingredient.name, name));
    if (at === -1) {
      // Listed somewhere else in the new recipe, so it moved. It didn't go away.
      if (!moved(name)) gone.push(name);
      continue;
    }
    const added = after.slice(next, at).filter(({ name: other }) => !before.some((ingredient) => sameIngredient(ingredient.name, other)));
    flush(added.map((ingredient) => ingredient.name));
    next = at + 1;
  }
  flush(
    after
      .slice(next)
      .filter(({ name: other }) => !before.some((ingredient) => sameIngredient(ingredient.name, other)))
      .map((ingredient) => ingredient.name),
  );
  return swaps;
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
  if (input.adapted) items.push(input.swaps.length > 0 ? { kind: 'swaps', swaps: input.swaps } : { kind: 'adapted' });
  for (const tweak of tweaksFor(input.profile, names).slice(0, 2)) items.push({ kind: 'tweak', tweak });
  if (input.homeNames.length > 0) {
    const match = pantryMatcher(input.homeNames)({ ingredients: onceEach(input.ingredients) });
    if (match.have > 0) items.push({ kind: 'pantry', ...match });
  }
  // Grams or spoons is a setting for every recipe: worth saying next to something else, not by itself.
  if (items.length > 0) items.splice(items[0].kind === 'servings' ? 1 : items.length, 0, { kind: 'units', system: input.system });
  return items;
}

type Adaptable = Pick<Recipe, 'ingredients' | 'diets' | 'kitchen_adapted_summary' | 'extraction_source' | 'extraction_status'>;

type Offer = { profile: KitchenProfile; recipe: Adaptable; justSaved: boolean };

/** Not one adapted already, a guessed recipe, which is already Pinch's own, or one that still misses parts. */
function canBeAdapted(recipe: Adaptable): boolean {
  if (recipe.kitchen_adapted_summary || recipe.extraction_source === 'invented') return false;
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

const inPhrase = (name: string) => (/^\p{Lu}\p{Ll}/u.test(name) ? name.charAt(0).toLocaleLowerCase() + name.slice(1) : name);

/** One item as a few words that can sit in a line: "for 2", "coconut milk instead of cream". */
export function madeYoursText(item: MadeYoursItem, t: TFunction): string {
  switch (item.kind) {
    case 'servings':
      return t('madeYours.servings', { n: item.count });
    case 'units':
      return t(item.system === 'metric' ? 'madeYours.unitsMetric' : 'madeYours.unitsOriginal');
    case 'adapted':
      return t('madeYours.adapted');
    case 'tweak':
      return t(`madeYours.${item.tweak.kind}`, { food: item.tweak.food });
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
