/**
 * How much of each dish to make for an event (PIN-223): how many portions a dish needs, and how to get there from the
 * recipe. A stew is made bigger; a cake is baked twice, because a tin twice the size isn't a recipe anyone tested.
 */
import type { RecipeCourse } from '../../types/recipe';
import type { EventNeed } from '../../types/event';
import { APPLIANCE_CATALOG, type ApplianceKey, type RecipeAppliance } from '../appliances';
import { foodWords } from '../pantry';

/** With more than one dish in a course people take some of each, so together they make a little more than one each. */
const SHARED_COURSE = 1.2;
/** The most a pot takes at once, in recipes. Above it, the dish is cooked in more than one go. */
const POT_LIMIT = 4;
/** From this many goes on, another dish is the better idea. */
export const TOO_MANY_BATCHES = 4;

export function portionsFor({
  people,
  dishesInCourse,
  onlyDishFor,
}: {
  people: number;
  dishesInCourse: number;
  /** Guests who can eat nothing else in this course. */
  onlyDishFor: number;
}): number {
  const dishes = Math.max(1, dishesInCourse);
  if (dishes === 1) return people;
  const reserved = Math.min(people, onlyDishFor);
  return Math.min(people, reserved + Math.ceil(((people - reserved) / dishes) * SHARED_COURSE));
}

/** Appliances with a fixed size: what goes in once is what the recipe makes. */
const FIXED_SIZE: ReadonlySet<string> = new Set<ApplianceKey>(['air_fryer', 'slow_cooker', 'pressure_cooker', 'rice_cooker', 'sous_vide', 'deep_fryer']);

/** Baked in a tin or a dish of a set size, whatever the course. */
const BAKED = new Set(
  ['cake', 'cheesecake', 'brownie', 'blondie', 'pie', 'tart', 'quiche', 'bread', 'loaf', 'focaccia', 'souffle', 'galette', 'cobbler', 'crumble', 'muffin', 'cupcake', 'pavlova'],
);

export type Scalable = { title: string; tags: string[]; courses: RecipeCourse[] | null; appliances: RecipeAppliance[] | null; servings: number };

const needsAppliance = (dish: Pick<Scalable, 'appliances'>, test: (key: string) => boolean) =>
  (dish.appliances ?? []).some((item) => item.required && item.origin === 'source' && test(item.key));

export function usesOven(dish: Pick<Scalable, 'appliances'>): boolean {
  return needsAppliance(dish, (key) => key === 'oven');
}

/** A dish that is made again rather than made bigger. */
export function isFixedSize(dish: Omit<Scalable, 'servings'>): boolean {
  if (needsAppliance(dish, (key) => FIXED_SIZE.has(key) && key in APPLIANCE_CATALOG)) return true;
  const words = [...foodWords(dish.title), ...dish.tags.flatMap(foodWords)];
  return usesOven(dish) && (dish.courses?.join() === 'dessert' || words.some((word) => BAKED.has(word)));
}

export type DishAmount = {
  /** How many times the recipe, in halves: 0.5, 1, 1.5, 2… Amounts are multiplied by this. */
  times: number;
  /** How many goes it is made in. 2 = make it twice. */
  batches: number;
};

export function amountFor(dish: Scalable, portions: number): DishAmount {
  const factor = portions / Math.max(1, dish.servings);
  if (isFixedSize(dish)) {
    // One cake for 8 still feeds 9.
    const batches = Math.max(1, Math.ceil(factor - 0.15));
    return { times: batches, batches };
  }
  const times = Math.max(0.5, Math.ceil(factor * 2 - 0.2) / 2);
  return { times, batches: Math.ceil(times / POT_LIMIT) };
}

/** The most guests who have only this dish in its course. `fits` says who can eat which dish. */
export function onlyDishFor(needs: EventNeed[], dishId: string, courseDishes: string[], fits: (dishId: string, need: EventNeed) => boolean): number {
  let most = 0;
  for (const need of needs) {
    if (need.guests == null || !fits(dishId, need)) continue;
    if (courseDishes.filter((id) => fits(id, need)).length === 1) most = Math.max(most, need.guests);
  }
  return most;
}
