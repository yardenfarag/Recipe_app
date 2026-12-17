/**
 * Cooking around a dog or a cat (PIN-241): the warning a recipe shows when it has food that is bad for the cook's pet.
 * Worked out on the device from the ingredients on screen, like the avoid list. The words are never "safe": a list can
 * miss a food, so a recipe with nothing found says only that, and what wasn't checked.
 */
import type { TFunction } from 'i18next';

import { isAppLanguageCode } from './appLanguages';
import { PET_KEYS, findLabelsToCheck, findPetFoods, type PetFoodKey, type PetKey } from './petFoods';

/** The pets in a kitchen profile, each once and in the usual order. Anything else is dropped. */
export function cleanPets(value: unknown): PetKey[] {
  return Array.isArray(value) ? PET_KEYS.filter((pet) => value.includes(pet)) : [];
}

export function togglePet(pets: readonly PetKey[] | undefined, pet: PetKey): PetKey[] {
  const current = pets ?? [];
  return cleanPets(current.includes(pet) ? current.filter((item) => item !== pet) : [...current, pet]);
}

/** One line of the warning. Two pets share a line when the same foods are bad for both. */
export type PetWarningLine = { pets: PetKey[]; foods: PetFoodKey[] };

export type PetWarning = {
  lines: PetWarningLine[];
  /** The ingredients behind the lines, as the recipe writes them. */
  ingredients: string[];
  /** Bought products that often have onion or garlic ("chicken stock"). */
  checkLabels: string[];
};

/** What a recipe has that is bad for these pets, or null when there is nothing to say. */
export function petWarning(ingredientNames: string[], pets: readonly PetKey[] | undefined): PetWarning | null {
  if (!pets?.length) return null;
  const lines: PetWarningLine[] = [];
  const found = new Set<string>();
  for (const pet of cleanPets(pets)) {
    const hits = findPetFoods(ingredientNames, pet);
    if (hits.length === 0) continue;
    for (const hit of hits) for (const name of hit.ingredients) found.add(name);
    const foods = hits.map((hit) => hit.food);
    const same = lines.find((line) => line.foods.join() === foods.join());
    if (same) same.pets.push(pet);
    else lines.push({ pets: [pet], foods });
  }
  const checkLabels = findLabelsToCheck(ingredientNames).filter((name) => !found.has(name));
  if (lines.length === 0 && checkLabels.length === 0) return null;
  return { lines, ingredients: [...found], checkLabels };
}

/** "Not for dogs: onion, garlic". */
export function petWarningLineText(line: PetWarningLine, t: TFunction): string {
  const foods = line.foods.map((food) => t(`pets.foods.${food}`)).join(', ');
  return t(`pets.notFor.${line.pets.length > 1 ? 'both' : line.pets[0]}`, { foods });
}

/**
 * Who to say "Nothing from our 'bad for dogs' list found" for, as the last part of `pets.nothingFound`. Null when there
 * is a warning instead, and when the lists can't tell: an import that missed details, or ingredients in a language they
 * don't cover (a French recipe nobody translated). `language` is the one the names are in.
 */
export function petsNothingFoundFor(
  recipe: { names: string[]; language: string | null; partial: boolean },
  pets: readonly PetKey[] | undefined,
): PetKey | 'both' | null {
  const asked = cleanPets(pets);
  if (asked.length === 0 || recipe.partial || recipe.names.length === 0) return null;
  if (!recipe.language || !isAppLanguageCode(recipe.language) || petWarning(recipe.names, asked)) return null;
  return asked.length > 1 ? 'both' : asked[0];
}
