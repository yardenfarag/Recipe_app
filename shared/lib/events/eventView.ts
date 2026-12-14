/** Words and dates for events (PIN-223), the same in both apps. */
import type { TFunction } from 'i18next';

import type { CookEvent, EventDetails, EventNeed } from '../../types/event';
import { EVENT_COURSES } from '../../types/event';
import type { Ingredient, Recipe, RecipeCourse } from '../../types/recipe';
import { applianceNameKey } from '../applianceDisplay';
import type { ApplianceKey } from '../appliances';
import { keepMixedNumbers } from '../bidi';
import { recipeIngredientsIn } from '../cachedTranslation';
import { formatRecipeDuration } from '../formatRecipeDuration';
import { addDays, dayOfWeek, parsePlanDate } from '../mealPlan/week';
import type { KitchenProfile } from '../kitchenProfile';
import type { KitchenAppliances } from '../ownedAppliances';
import type { DishAmount } from './amounts';
import { dishKey, type EventCard, type MenuDish, type MenuNote, type MenuView, type MenuWarning } from './menu';
import { needsFromKitchen } from './needs';
import type { ShoppingDish } from './shopping';

/** "Friday, December 18": with the year when it isn't this one. */
export function eventDateText(date: string, language: string, today: string): string {
  const year = date.slice(0, 4) === today.slice(0, 4) || Math.abs(daysBetween(today, date)) < 180 ? {} : { year: 'numeric' as const };
  return new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long', ...year }).format(parsePlanDate(date));
}

export function daysBetween(from: string, to: string): number {
  // Noon to noon: a day the clocks change still counts as one.
  return Math.round((parsePlanDate(to).getTime() - parsePlanDate(from).getTime()) / 86_400_000);
}

/** Events from today on, the nearest first, and the past ones, the latest first. */
export function splitEvents(events: CookEvent[], today: string): { upcoming: CookEvent[]; past: CookEvent[] } {
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date));
  return { upcoming: sorted.filter((event) => event.date >= today), past: sorted.filter((event) => event.date < today).reverse() };
}

/** "Friday dinner is in 5 days" */
export function countdownText(event: Pick<CookEvent, 'name' | 'date'>, today: string, t: TFunction): string {
  const days = daysBetween(today, event.date);
  if (days <= 0) return t('events.isToday', { name: event.name });
  if (days === 1) return t('events.isTomorrow', { name: event.name });
  return t('events.isInDays', { name: event.name, count: days });
}

/** "12 people, 6 dishes" */
export function eventSizeText(event: Pick<CookEvent, 'people' | 'dishes'>, t: TFunction): string {
  const people = t('events.people', { count: event.people });
  return event.dishes.length > 0 ? t('events.peopleAndDishes', { people, dishes: t('events.dishes', { count: event.dishes.length }) }) : people;
}

/** The next Friday (or tomorrow, when that is Friday today): most people cook for guests at the weekend. */
export function suggestedDate(today: string): string {
  const away = (5 - dayOfWeek(today) + 7) % 7;
  return addDays(today, away === 0 ? 7 : away);
}

/** What a new event starts from: the host's own allergies, diets and kitchen. */
export function newEventDetails(today: string, kitchen: KitchenProfile | null, appliances: KitchenAppliances | null): EventDetails {
  return {
    name: '',
    date: suggestedDate(today),
    people: 6,
    needs: kitchen ? needsFromKitchen(kitchen) : [],
    courses: { starter: 1, main: 2, side: 1, dessert: 1 },
    missingAppliances: appliances?.notOwned ?? [],
  };
}

/** Appliances worth asking about on the event form: what most menus use. The rest comes from the kitchen profile. */
export const EVENT_APPLIANCES: ApplianceKey[] = ['oven', 'stovetop', 'grill', 'microwave', 'blender', 'food_processor', 'stand_mixer', 'air_fryer', 'slow_cooker', 'pressure_cooker'];

/** "Nuts", "Vegan", or the words someone typed. */
export function needName(need: EventNeed, t: TFunction): string {
  if (need.kind === 'other') return need.key;
  return need.kind === 'allergy' ? t(`avoid.allergens.${need.key}`) : t(`recipe.variants.${need.key}.label`);
}

/** "No nuts" for an allergy, "Vegan" for a diet. */
export function needTitle(need: EventNeed, t: TFunction): string {
  return need.kind === 'diet' ? needName(need, t) : t('events.needs.without', { food: needName(need, t) });
}

/** "Everyone, in every dish", or "2 guests". */
export function needReach(need: EventNeed, t: TFunction): string {
  return need.guests == null ? t('events.needs.everyone') : t('events.needs.guests', { count: need.guests });
}

export const courseName = (course: RecipeCourse, t: TFunction) => t(`events.course.${course}`);

/** "Starters and mains". The phone's engine has no Intl.ListFormat on every version. */
export function listText(items: string[], language: string): string {
  return typeof Intl.ListFormat === 'function' ? new Intl.ListFormat(language, { type: 'conjunction' }).format(items) : items.join(', ');
}

export function noteText(note: MenuNote, t: TFunction): string {
  switch (note.key) {
    case 'everyone':
      if (note.need.kind === 'diet') return t('events.note.diet', { diet: needName(note.need, t) });
      return note.need.kind === 'other' ? t('events.note.typed', { food: needName(note.need, t) }) : t('events.note.allergy', { food: needName(note.need, t) });
    case 'covered':
      return t('events.note.covered', { need: needTitle(note.need, t), count: note.need.guests ?? 1 });
    case 'kosher':
      return t('events.note.kosher');
    case 'bakeAhead':
      return t('events.note.bakeAhead');
  }
}

export function warningText(warning: MenuWarning, t: TFunction, language: string): string {
  switch (warning.key) {
    case 'short':
      return t('events.warning.short', { course: courseName(warning.course, t), count: warning.missing });
    case 'uncovered':
      return t('events.warning.uncovered', { need: needTitle(warning.need, t), courses: listText(warning.courses.map((course) => courseName(course, t)), language) });
    case 'meatAndDairy':
      return t('events.warning.meatAndDairy');
    case 'oven':
      return t('events.warning.oven', { count: warning.dishes });
  }
}

/** "1½× the recipe", "Make it twice". */
export function amountText(amount: DishAmount, t: TFunction): string {
  return keepMixedNumbers(amountWords(amount, t));
}

function amountWords({ times, batches }: DishAmount, t: TFunction): string {
  if (times === 1) return t('events.amount.once');
  if (times === batches) return t('events.amount.again', { count: batches });
  const text = times === 0.5 ? '½' : `${Math.floor(times)}${times % 1 ? '½' : ''}`;
  return batches > 1 ? t('events.amount.inBatches', { times: text, count: batches }) : t('events.amount.times', { times: text });
}

export const dishCount = (details: Pick<EventDetails, 'courses'>) => EVENT_COURSES.reduce((total, course) => total + (details.courses[course] ?? 0), 0);

/** The name an event gets when the host doesn't type one: "Friday dinner". */
export function defaultEventName(date: string, language: string, t: TFunction): string {
  const weekday = new Intl.DateTimeFormat(language, { weekday: 'long' }).format(parsePlanDate(date));
  return t('events.defaultName', { weekday });
}

/** "40m · 2× recipe": how long a dish takes and how much of it to make. */
export function dishFactsText(dish: MenuDish, t: TFunction): string {
  const minutes = dish.candidate?.minutes;
  const time = minutes ? formatRecipeDuration(minutes, { minutes: t('recipe.durationMin'), hours: t('recipe.durationHr') }) : null;
  return [time, dish.candidate ? amountText(dish.amount, t) : null].filter(Boolean).join(' · ');
}

export type DishWarning = { text: string; serious: boolean };

/** What to say under a dish that isn't right for this event. Serious: an allergy is in it. */
export function dishWarnings(dish: MenuDish, t: TFunction): DishWarning[] {
  const problems = dish.problems.map(({ need, fit }): DishWarning => {
    if (fit === 'unknown') return { text: t('events.problem.unchecked', { food: needName(need, t) }), serious: need.kind !== 'diet' };
    return need.kind === 'diet'
      ? { text: t('events.problem.diet', { diet: needName(need, t) }), serious: false }
      : { text: t('events.problem.has', { food: needName(need, t) }), serious: true };
  });
  return [
    ...problems,
    ...dish.missingAppliances.map((key) => ({ text: t('events.problem.appliance', { appliance: t(applianceNameKey(key)) }), serious: false })),
    ...(dish.tooMuch ? [{ text: t('events.problem.tooMuch'), serious: false }] : []),
  ];
}

/** Whether a dish's recipe no longer exists. `read`: the recipes behind the menu have been looked up. */
export function isDishGone(dish: MenuDish, event: Pick<CookEvent, 'dishes'>, read: boolean): boolean {
  if (dish.candidate) return false;
  const row = event.dishes.find((one) => one.id === dish.id);
  return read || !row || dishKey(row) == null;
}

/**
 * The dishes of a menu with their ingredients, to shop for. Dishes whose recipe is gone are left out; `missing` names
 * them. `cardIngredients`: the Hub recipes' translated rows, where there are any.
 */
export function shoppingDishes(
  view: MenuView,
  from: { recipes: Recipe[]; cards: Record<string, EventCard>; cardIngredients: Record<string, Ingredient[]>; language: string },
): { dishes: ShoppingDish[]; missing: string[] } {
  const mine = new Map(from.recipes.map((recipe) => [recipe.id, recipe]));
  const dishes: ShoppingDish[] = [];
  const missing: string[] = [];
  for (const dish of view.dishes) {
    const recipe = dish.candidate?.source === 'library' ? mine.get(dish.candidate.id) : undefined;
    const card = dish.candidate?.source === 'hub' ? from.cards[dish.candidate.id] : undefined;
    const own = recipe?.ingredients ?? card?.ingredients;
    if (!own) {
      missing.push(dish.title);
      continue;
    }
    const translated = card && from.cardIngredients[card.id];
    const lines = recipe ? recipeIngredientsIn(recipe, from.language).ingredients : translated?.length === own.length ? translated : own;
    dishes.push({
      id: dish.id,
      title: dish.title,
      course: dish.course,
      recipeId: recipe?.id ?? null,
      ingredients: lines,
      ownNames: lines.length === own.length ? own.map((row) => row.name) : [],
      times: dish.amount.times,
    });
  }
  return { dishes, missing };
}

/**
 * What of those dishes still has to go on the shopping list: all of a dish that isn't on it, and of one that is, only
 * what more guests (or fewer dishes) ask for since. `everything`: all of them, whatever is on the list.
 */
export function dishesToList(view: MenuView, dishes: ShoppingDish[], everything = false): ShoppingDish[] {
  if (everything) return dishes;
  const byId = new Map(view.dishes.map((dish) => [dish.id, dish]));
  return dishes.flatMap((dish) => {
    const on = byId.get(dish.id);
    if (!on?.listedAt) return [dish];
    const more = dish.times - (on.listedTimes ?? dish.times);
    return more > 0 ? [{ ...dish, times: more }] : [];
  });
}

/** Only what the host filled in, without the menu and the link. */
export function detailsOf({ name, date, people, needs, courses, missingAppliances }: EventDetails): EventDetails {
  return { name, date, people, needs, courses, missingAppliances };
}

/** Whether a change to an event can change its menu. Its name and date can't. */
export function changesMenu(before: EventDetails, after: EventDetails): boolean {
  const rules = (details: EventDetails) => JSON.stringify([details.needs, EVENT_COURSES.map((course) => details.courses[course]), [...details.missingAppliances].sort()]);
  return rules(before) !== rules(after);
}
