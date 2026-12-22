import type { LlmRecipe } from '../extraction/recipeExtraction.ts';
import type { AskKitchen } from './askKitchen.ts';
import type { AskBrief } from './askRead.ts';
import {
  allergenFor,
  ALLERGEN_KEYS,
  type AllergenKey,
  type AvoidList,
  dislikeSuggestionFor,
  findAvoidMatches,
  isAllergenKey,
  isSeasoning,
  normalizeFoodText,
} from './remixAvoidList.ts';
import { findLabelsToCheck, findPetFoods } from './remixPetFoods.ts';

/**
 * What plain code checks in a recipe Ask Pinch wrote (ADR 045): the word lists decide, not a model. Nothing here ever
 * makes a recipe "safe"; it catches what a model can get wrong.
 *
 * - `pet_food`: a treat with food that is bad for its pet (ADR 044).
 * - `baby_food`: food for a baby under 1 with honey, popcorn, or added salt or sugar.
 * - `asked_without`: something the ask itself leaves out ("no milk", "I'm allergic to peanuts").
 * - `avoid_list`: an allergen from the cook's avoid list that the ask didn't ask for.
 *
 * Each one gets one more try. After that, only `avoid_list` may stay: the app's avoid warning shows it on the recipe.
 * Nothing in the app would warn about the others, so they are never handed over (askPinch.ts refunds them).
 */
export type RecipeProblemKind = 'pet_food' | 'baby_food' | 'asked_without' | 'avoid_list';

export type RecipeProblem = {
  kind: RecipeProblemKind;
  /** The instruction for one more try. It names the ingredients. */
  fix: string;
  /** The ingredients it found, as the recipe names them: the app names them when the ask is refused (PIN-246). */
  ingredients: string[];
};

/** The problem that keeps a recipe from the cook, or undefined when none does. */
export function blockingProblem(problems: RecipeProblem[]): RecipeProblem | undefined {
  return problems.find((problem) => problem.kind !== 'avoid_list');
}

/** A baby's age the ask gives, from which honey is fine. Without one, the under-1 rules hold (ADR 045). */
const HONEY_FROM_MONTHS = 12;

export function underOne(brief: AskBrief): boolean {
  return brief.eater === 'baby' && !(brief.babyAgeMonths !== null && brief.babyAgeMonths >= HONEY_FROM_MONTHS);
}

/** Honey (infant botulism) and popcorn (choking), in the five languages. Matched like a typed allergy. */
export const NOT_UNDER_ONE: AvoidList = {
  allergies: [],
  otherAllergies: ['honey', 'דבש', 'miel', 'мед', 'меда', 'медом', 'عسل', 'popcorn', 'פופקורן', 'palomitas', 'попкорн', 'فشار'],
  dislikes: [],
};
/** Not honey, though the names start with it. */
export const HONEY_NAMED = /honeydew|honeynut|honeycrisp/i;

/** What the cook said: the ask, the answers to Pinch's questions, and whether they left any question unanswered. */
export type Said = { ask: string; answers: string[]; skipped: boolean };

function allSaid(said: Said): string {
  return [said.ask, ...said.answers].join('. ');
}

/** Everything the checks found in a written recipe, worst first; empty when it is fine. */
export function recipeProblems(recipe: LlmRecipe, brief: AskBrief, kitchen: AskKitchen, said: Said): RecipeProblem[] {
  const names = recipe.ingredients.map((i) => i.name);
  const problems: RecipeProblem[] = [];
  const add = (kind: RecipeProblemKind, found: string[], why: string) => {
    if (found.length) problems.push({ kind, fix: `${why}: ${found.join(', ')}`, ingredients: found });
  };
  const { eater } = brief;

  if (eater === 'dog' || eater === 'cat') {
    const bad = foundInBoth(names, (list) => [...findPetFoods(list, eater).flatMap((hit) => hit.ingredients), ...findLabelsToCheck(list)]);
    add('pet_food', bad, `these are bad for a ${eater}; leave them out`);
  }
  if (underOne(brief)) {
    const bad = foundInBoth(names, (list) => [
      ...allergyHits(list.filter((name) => !HONEY_NAMED.test(name)), NOT_UNDER_ONE),
      ...list.filter((name) => isSeasoning(name, 'salt') || isSeasoning(name, 'sugar')).map((name) => name.trim()),
    ]);
    add('baby_food', bad, 'these are not for a baby under 1; leave them out');
  }

  const excluded = excludedAllergens(brief, said);
  add(
    'asked_without',
    foundInBoth(names, (list) => [
      ...allergyHits(list, { allergies: excluded, otherAllergies: [], dislikes: [] }),
      ...brief.without.flatMap((item) => namedHits(list, item)),
    ]),
    "the cook asked for a recipe without these, maybe because of an allergy; leave them out or swap them",
  );

  // Not for a pet: it isn't the cook (ADR 044). A baby eats in the same kitchen, so the list holds for baby food too.
  if (eater === 'people' || eater === 'baby') {
    const avoid = notAskedFor(kitchen.avoid, brief, said);
    add(
      'avoid_list',
      foundInBoth(names, (list) => allergyHits(list, avoid)),
      "the cook is allergic and didn't ask for these; leave them out or swap them",
    );
  }
  return problems;
}

function allergyHits(names: string[], list: AvoidList): string[] {
  return findAvoidMatches(names, list).allergies.flatMap((hit) => hit.ingredients);
}

/**
 * The ingredients that are this left-out food by name. The word lists would widen "without cream" to all dairy and
 * "without onion" to shallots, which the cook didn't ask for, so a hit must also have the word in it. Leaving out a
 * whole allergen is `excludedAllergens`.
 */
function namedHits(names: string[], item: string): string[] {
  const hits = allergyHits(names, { allergies: [], otherAllergies: [item], dislikes: [] }).filter((name) => !standsInFor(name, item));
  if (!allergenFor(item) && !dislikeSuggestionFor(item)) return hits;
  const stems = normalizeFoodText(item).split(' ').map((word) => (word.length > 3 ? word.slice(0, -1) : word));
  return hits.filter((name) => stems.every((stem) => normalizeFoodText(name).includes(stem)));
}

const only = (...allergies: AllergenKey[]): AvoidList => ({ allergies, otherAllergies: [], dislikes: [] });

/** Made from plants, in the five languages: stands in for any food from an animal. */
const PLANT_NAMED = /vegan|plant[\s-]based|meat[\s-]?free|meatless|טבעונ|מהצומח|צמחי(?!ו)|веган|растительн|نباتي/iu;
/** Says only that it has no meat or fish: a "vegetarian cheese" is still milk. */
const MEATLESS_NAMED = /vegetarian|veggie|צמחוני|תחליף|вегетариан/iu;

/**
 * "Vegan chicken strips" for a cook who said "without chicken": what they asked for, not a miss. Only for food from an
 * animal, so "vegan peanut butter" is still peanuts.
 */
function standsInFor(name: string, item: string): boolean {
  if (allergyHits([item], only('meat', 'fish', 'shellfish')).length) return PLANT_NAMED.test(name) || MEATLESS_NAMED.test(name);
  return allergyHits([item], only('milk', 'eggs')).length > 0 && PLANT_NAMED.test(name);
}

/**
 * An ingredient name a check finds both as written and without what it says it is not, so neither reading alone makes
 * a false alarm: "peanut butter with no xylitol or birch sugar" is flagged as written (birch sugar) but not as peanut
 * butter, and "chicken stock with no onion or garlic" is fine as written (ADR 044 allows it) but not as plain stock. A
 * food that is really there ("garlic, not too much") is found both ways. Returned as written.
 */
function foundInBoth(names: string[], find: (names: string[]) => string[]): string[] {
  const written = new Set(find(names));
  const plain = names.map(withoutWhatItIsNot);
  const plainHits = new Set(find(plain));
  return [...new Set(names.filter((name, i) => written.has(name.trim()) && plainHits.has(plain[i].trim())))];
}

/**
 * An ingredient name without what it says it isn't: "vegetable oil, not peanut oil" is vegetable oil, and "peanut butter
 * with no xylitol or birch sugar" is peanut butter. The word lists already read "xylitol-free" and "without", but not a
 * list after "no" or "not" (the writer check of 18 Dec 2026 flagged both). Only the words after the negation go.
 */
export function withoutWhatItIsNot(name: string): string {
  return name.replace(/(?:^|[\s,;(])(?:with no|not|no|without|instead of|rather than|free of|ללא|בלי|לא|במקום)\s.*$/iu, '').replace(/[\s,;(]+$/u, '') || name;
}

/**
 * The part of an ask that names an allergy, in the five languages: "allergic to peanuts and milk", "a nut allergy" (with
 * the word before it), "אלרגית לבוטנים". It ends with the sentence or at a comma.
 */
const ALLERGY_CLAUSE = /(?:\p{L}+[\s-]+allerg(?:y|ies)|allerg|alérg|alerg|аллерг|אלרג|حساسي|تحسس)[^,.;!?\n]*/giu;

/** What an ask or an answer leaves out in so many words: "Without peanuts", "בלי ביצים". The group is the food. */
const WITHOUT_CLAUSE = /(?<!\p{L})(?:without|with no|no|leave out|ללא|בלי|sin|без|بدون|بلا|من دون)((?:\s+(?!(?:with|but|con|с|со|но|עם|אבל|مع)\s)[^\s,.;!?]+){1,4})/giu;

/**
 * The allergens the ask itself leaves out. The reading says which. When it says none, an allergy the cook typed is read
 * here in code, so a reading that missed it doesn't pass "pad thai, I'm allergic to peanuts" as an ask for peanuts.
 */
export function excludedAllergens(brief: AskBrief, said: Said): AllergenKey[] {
  // "Without milk" is the whole group by its own name, also when the reading only listed it as an ingredient.
  const groups = brief.without.map((item) => normalizeFoodText(item).replace(/ /g, '_')).filter(isAllergenKey);
  const read = [...new Set([...brief.avoid, ...groups])];
  if (read.length) return read;
  const named = (allSaid(said).match(ALLERGY_CLAUSE) ?? []).flatMap((clause) => [
    // "Allergic to chicken" is chicken, not all meat, so only the word "meat" itself counts (as on the avoid list).
    ...findAvoidMatches([clause], { allergies: ALLERGEN_KEYS.filter((key) => key !== 'meat'), otherAllergies: [], dislikes: [] })
      .allergies.flatMap((hit) => (hit.allergen ? [hit.allergen] : [])),
    ...clause.split(/\s+/).map(allergenFor).filter((key) => key === 'meat'),
  ]);
  return [...new Set(named)];
}

/** What a text names without leaving it out, and what it leaves out. */
function wantedIn(text: string): string {
  return text.replace(ALLERGY_CLAUSE, ' ').replace(WITHOUT_CLAUSE, ' ');
}
function leftOutIn(text: string): string[] {
  return [...text.matchAll(WITHOUT_CLAUSE)].map((match) => match[1].trim());
}

/**
 * The cook's allergies minus the ones the cook asks for ("peanut butter cookies" from a peanut allergy). Naming one to
 * leave it out isn't asking for it: those stay. An answer decides over the ask. With a question left unanswered
 * ("Skip", "Surprise me") only an answer can ask for one: the question may have been about the allergy (ADR 045).
 */
export function notAskedFor(avoid: AvoidList, brief: AskBrief, said: Said): AvoidList {
  const excluded = excludedAllergens(brief, said);
  const answers = said.answers.join('. ');
  const asked = (list: AvoidList) => {
    const has = (texts: string[]) => allergyHits(texts, list).length > 0;
    if (has(brief.without) || has(leftOutIn(answers))) return false;
    if (has([wantedIn(answers)])) return true;
    if (said.skipped) return false;
    // "Yes, keep them" names no food; the reading says which one it means.
    if (has(brief.mustUse)) return true;
    return has([wantedIn(said.ask)]) && !has(leftOutIn(said.ask));
  };
  return {
    allergies: avoid.allergies.filter((key) => excluded.includes(key) || !asked(only(key))),
    otherAllergies: avoid.otherAllergies.filter((item) => !asked({ allergies: [], otherAllergies: [item], dislikes: [] })),
    dislikes: [],
  };
}

/** The foods to use that the avoid list doesn't rule out: the writer is never told to use one and to leave it out. */
export function mayUse(mustUse: string[], avoid: AvoidList): string[] {
  return mustUse.filter((item) => allergyHits([item], avoid).length === 0);
}
