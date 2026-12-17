/**
 * Who can eat what (PIN-223): the allergies and diets of an event, and whether a recipe fits them.
 *
 * A recipe has two labels from the server, the diets it fits and the foods it contains, and the cook's device has its
 * own word search (the avoid list). When they disagree, the stricter one counts. A recipe nobody has checked is
 * "unknown", and the menu never picks it for someone it could hurt.
 */
import type { EventNeed } from '../../types/event';
import { allergenFor, cleanAvoidItem, findAvoidMatches, isAllergenKey, type AllergenKey, type AvoidList } from '../avoidList';
import type { KitchenDietKey, KitchenProfile } from '../kitchenProfile';

export const MAX_EVENT_PEOPLE = 48;
export const MAX_EVENT_NEEDS = 12;

/** Diets a recipe can be checked against (the Hub's list: "healthier" isn't one), most asked for first. */
export const EVENT_DIETS: readonly KitchenDietKey[] = [
  'vegetarian', 'vegan', 'gluten_free', 'dairy_free', 'kosher', 'halal', 'pescatarian', 'low_carb', 'keto', 'paleo', 'mediterranean', 'high_protein',
];

/** What a recipe with this diet label can't contain. */
const NEVER_IN: Partial<Record<KitchenDietKey, string[]>> = {
  vegan: ['milk', 'eggs', 'fish', 'shellfish', 'meat', 'pork'],
  vegetarian: ['fish', 'shellfish', 'meat', 'pork'],
  pescatarian: ['meat', 'pork'],
  gluten_free: ['gluten'],
  dairy_free: ['milk'],
  kosher: ['shellfish', 'pork'],
  halal: ['pork'],
};

/** The diet label that says the same thing as an allergy. */
const DIET_WITHOUT: Partial<Record<AllergenKey, KitchenDietKey>> = { milk: 'dairy_free', gluten: 'gluten_free', meat: 'pescatarian' };

export type NeedId = string;
export const needId = (need: EventNeed): NeedId => `${need.kind}:${need.key}`;

export function cleanNeeds(value: unknown, people: number): EventNeed[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<NeedId>();
  const out: EventNeed[] = [];
  for (const row of value as Record<string, unknown>[]) {
    if (!row || typeof row !== 'object') continue;
    const some = typeof row.guests === 'number' && Number.isInteger(row.guests) && row.guests >= 1;
    // "Some guests" that is all of them means everyone.
    const guests = some && (row.guests as number) < people ? (row.guests as number) : null;
    let need: EventNeed | null = null;
    if (row.kind === 'allergy' && isAllergenKey(row.key)) need = { kind: 'allergy', key: row.key, guests };
    else if (row.kind === 'diet' && EVENT_DIETS.includes(row.key as KitchenDietKey)) need = { kind: 'diet', key: row.key as KitchenDietKey, guests };
    else if (row.kind === 'other') {
      const name = cleanAvoidItem(row.key);
      const known = name ? allergenFor(name) : null;
      if (known) need = { kind: 'allergy', key: known, guests };
      else if (name) need = { kind: 'other', key: name, guests };
    }
    if (!need || seen.has(needId(need))) continue;
    seen.add(needId(need));
    out.push(need);
  }
  return out.slice(0, MAX_EVENT_NEEDS);
}

/** What the host's own kitchen profile says, to start from: they eat too. */
export function needsFromKitchen(kitchen: Pick<KitchenProfile, 'allergies' | 'otherAllergies' | 'diets'>): EventNeed[] {
  return cleanNeeds(
    [
      ...kitchen.allergies.map((key) => ({ kind: 'allergy', key })),
      ...kitchen.otherAllergies.map((key) => ({ kind: 'other', key })),
      ...kitchen.diets.map((key) => ({ kind: 'diet', key })),
    ],
    MAX_EVENT_PEOPLE,
  );
}

/** What is known about what's in a recipe. */
export type FoodLabels = {
  /** Diets it fits as written. Null = not checked. */
  diets: string[] | null;
  /** Allergens and common dislikes in it. Null = not checked. */
  contains: string[] | null;
  /** Ingredient names, as written and in the app language. */
  names: string[];
  /** Whether `names` has them in the app language. Without it a typed allergy can't be looked for. */
  namesInAppLanguage: boolean;
};

export type Fit = 'yes' | 'no' | 'unknown';

const only = (list: Partial<AvoidList>): AvoidList => ({ allergies: [], otherAllergies: [], dislikes: [], ...list });
const mentions = (names: string[], list: Partial<AvoidList>) => findAvoidMatches(names, only(list)).allergies.length > 0;

export function fitsNeed(food: FoodLabels, need: EventNeed): Fit {
  if (need.kind === 'other') {
    if (mentions(food.names, { otherAllergies: [need.key] })) return 'no';
    // "קיווי" isn't found in an English list: not finding it says nothing.
    return food.namesInAppLanguage && food.names.length > 0 ? 'yes' : 'unknown';
  }

  if (need.kind === 'allergy') {
    const diet = DIET_WITHOUT[need.key];
    if (food.contains?.includes(need.key) || mentions(food.names, { allergies: [need.key] })) return 'no';
    if (diet && food.diets && !food.diets.includes(diet)) return 'no';
    return food.contains ? 'yes' : 'unknown';
  }

  if (!food.diets) return 'unknown';
  if (!food.diets.includes(need.key)) return 'no';
  const never = NEVER_IN[need.key] ?? [];
  if (food.contains?.some((key) => never.includes(key))) return 'no';
  const allergens = never.filter(isAllergenKey);
  return allergens.length > 0 && mentions(food.names, { allergies: allergens }) ? 'no' : 'yes';
}

/** For the kosher rule, which looks at the whole menu: has it meat or poultry, or dairy? When unsure, it has. */
export function kosherKind(food: FoodLabels): { meat: boolean; dairy: boolean } {
  const diets = food.diets ?? [];
  const dairyFree = diets.includes('dairy_free') || diets.includes('vegan');
  return {
    meat: !['pescatarian', 'vegetarian', 'vegan'].some((diet) => diets.includes(diet)),
    dairy: !!food.contains?.includes('milk') || !dairyFree || mentions(food.names, { allergies: ['milk'] }),
  };
}

/** The diets worth naming on a dish, the most telling first: the event's own, then vegan or vegetarian. */
export function suitedDiets(food: FoodLabels, needs: EventNeed[]): KitchenDietKey[] {
  const fits = (key: KitchenDietKey) => fitsNeed(food, { kind: 'diet', key, guests: null }) === 'yes';
  const asked = needs.flatMap((need) => (need.kind === 'diet' && fits(need.key) ? [need.key] : []));
  const general = (['vegan', 'vegetarian', 'pescatarian'] as const).find(fits);
  // "Vegan, vegetarian" says one thing twice.
  const all = [...new Set([...asked, ...(general && !asked.includes('vegan') ? [general] : [])])];
  const shown = all.includes('vegan') ? all.filter((key) => !['vegetarian', 'pescatarian', 'dairy_free'].includes(key)) : all;
  if (shown.length > 0) return shown.slice(0, 2);
  return (['dairy_free', 'gluten_free'] as const).filter(fits).slice(0, 1);
}
