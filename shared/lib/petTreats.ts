/**
 * Homemade treats for dogs and cats (PIN-243). They live in the Hub under their own heading, and nothing that picks food
 * for people may pick one: the Hub's lists leave them out in the database, and code that picks from the Library asks
 * `isPetTreat`.
 */
import type { TFunction } from 'i18next';

import { withoutNegatedPhrases } from './avoidList';
import type { PetKey } from './petFoods';
import { cleanPets } from './pets';

type WithTreat = { treat_for?: PetKey[] | null };

export function isPetTreat(recipe: WithTreat): boolean {
  return cleanPets(recipe.treat_for).length > 0;
}

/** "For dogs", "For cats" or "For dogs and cats"; null for food for people. */
export function petTreatLabel(recipe: WithTreat, t: TFunction): string | null {
  const pets = cleanPets(recipe.treat_for);
  if (pets.length === 0) return null;
  return t(`petTreats.for.${pets.length > 1 ? 'both' : pets[0]}`);
}

const PEANUT_BUTTER =
  /peanut[\s-]*butter|חמאת בוטנים|(crema|mantequilla) de (cacahuete|cacahuate|mani|maní)|арахисов\S* (паст|масл)\S*|زبدة (الفول السوداني|فول سوداني)/iu;

/** Whether to remind about xylitol, which some peanut butter has. Not when the recipe already names one without it. */
export function needsXylitolCheck(recipe: WithTreat & { ingredients: { name?: string }[] }): boolean {
  if (!cleanPets(recipe.treat_for).includes('dog')) return false;
  return recipe.ingredients.some(({ name = '' }) => PEANUT_BUTTER.test(name) && withoutNegatedPhrases(name) === name.replace(/\s+/g, ' ').trim());
}

/** The Hub shows the way to the treats only once there are this many, so nobody finds an empty shelf. */
export const PET_TREATS_SHOWN_FROM = 6;
