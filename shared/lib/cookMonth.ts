import type { TFunction } from 'i18next';

import type { Recipe } from '../types/recipe';
import { isNewCook } from './cooks';
import { formatCookedDate } from './formatCookedDate';
import { addDays, toPlanDate, weekOf, type WeekStart } from './mealPlan/week';

/**
 * "Your month in cooking" (PIN-194), counted once for both apps from the cook record (`recipe_cooks`, PIN-193). Days,
 * weeks and months are the cook's own: their clock, and the week of their language.
 *
 * It never scolds: a month with nothing cooked shows nothing, and a broken streak just stops showing.
 */

/** One time a recipe was cooked. `recipe_id` is null once the recipe is deleted: the meal still counts. */
export type Cook = { recipe_id: string | null; cooked_at: string };

/** "2026-12" */
export type Month = string;

export type MonthSummary = {
  month: Month;
  meals: number;
  /** Recipes cooked for the first time ever in this month. */
  firstTime: number;
  /** The week with the most meals, cut to the month. Null when no week had two. */
  bestWeek: { from: string; to: string; meals: number } | null;
};

/** One week isn't a streak yet. */
export const STREAK_FROM = 2;
/** Last month's recap waits this many days of the new month for the cook to open the app. */
export const RECAP_DAYS = 10;

const dayOfCook = (cook: Cook) => toPlanDate(new Date(cook.cooked_at));

export const monthOf = (day: string): Month => day.slice(0, 7);

const firstDay = (month: Month) => `${month}-01`;
const lastDay = (month: Month) => addDays(firstDay(nextMonth(month)), -1);

export const previousMonth = (month: Month): Month => monthOf(addDays(firstDay(month), -1));
// The 28th plus four days is always in the next month.
export const nextMonth = (month: Month): Month => monthOf(addDays(`${month}-28`, 4));

/** When a month starts and ends on this device's clock, to ask the database for its cooks. */
export function monthBounds(month: Month): { from: string; before: string } {
  const start = (value: Month) => {
    const [year, number] = value.split('-').map(Number);
    return new Date(year, number - 1, 1).toISOString();
  };
  return { from: start(month), before: start(nextMonth(month)) };
}

/**
 * The record, plus what the loaded recipes know and it doesn't yet: a recipe just marked cooked counts at once, before
 * the record is read again.
 */
export function withJustCooked(cooks: Cook[], recipes: Pick<Recipe, 'id' | 'last_cooked_at'>[]): Cook[] {
  const last = new Map<string, string>();
  for (const { recipe_id, cooked_at } of cooks) {
    if (!recipe_id) continue;
    const known = last.get(recipe_id);
    if (!known || Date.parse(cooked_at) > Date.parse(known)) last.set(recipe_id, cooked_at);
  }
  const fresh = recipes.flatMap(({ id, last_cooked_at }) =>
    last_cooked_at && isNewCook(last.get(id), last_cooked_at) ? [{ recipe_id: id, cooked_at: last_cooked_at }] : [],
  );
  return fresh.length > 0 ? [...cooks, ...fresh] : cooks;
}

export function summarizeMonth(cooks: Cook[], month: Month, weekStart: WeekStart): MonthSummary {
  const firstCooked = new Map<string, string>();
  const byWeek = new Map<string, number>();
  let meals = 0;
  for (const cook of cooks) {
    const day = dayOfCook(cook);
    if (cook.recipe_id) {
      const known = firstCooked.get(cook.recipe_id);
      if (!known || day < known) firstCooked.set(cook.recipe_id, day);
    }
    if (monthOf(day) !== month) continue;
    meals += 1;
    const week = weekOf(day, weekStart).start;
    byWeek.set(week, (byWeek.get(week) ?? 0) + 1);
  }
  let best: { start: string; meals: number } | null = null;
  for (const [start, count] of byWeek) {
    if (count >= 2 && (!best || count > best.meals || (count === best.meals && start < best.start))) best = { start, meals: count };
  }
  const end = best ? addDays(best.start, 6) : '';
  return {
    month,
    meals,
    firstTime: [...firstCooked.values()].filter((day) => monthOf(day) === month).length,
    bestWeek: best && {
      from: best.start < firstDay(month) ? firstDay(month) : best.start,
      to: end > lastDay(month) ? lastDay(month) : end,
      meals: best.meals,
    },
  };
}

/**
 * How many weeks in a row had a cook. A week with nothing cooked yet doesn't end it until the week is over. 0 when
 * there is no streak to show.
 */
export function weekStreak(cooks: Cook[], today: string, weekStart: WeekStart): number {
  const weeks = new Set(cooks.map((cook) => weekOf(dayOfCook(cook), weekStart).start));
  let week = weekOf(today, weekStart).start;
  if (!weeks.has(week)) week = addDays(week, -7);
  let count = 0;
  while (weeks.has(week)) {
    count += 1;
    week = addDays(week, -7);
  }
  return count >= STREAK_FROM ? count : 0;
}

export type CookMonthCard = MonthSummary & { kind: 'now' | 'recap'; streak: number };

/**
 * What the Library's card says: last month, early in a new one until the cook has seen it, else this month. Null when
 * there is nothing to be glad about.
 */
export function cookMonthCard(
  cooks: Cook[],
  { today, weekStart, recapSeen }: { today: string; weekStart: WeekStart; recapSeen: Month | null },
): CookMonthCard | null {
  const month = monthOf(today);
  const last = previousMonth(month);
  if (Number(today.slice(8)) <= RECAP_DAYS && recapSeen !== last) {
    const recap = summarizeMonth(cooks, last, weekStart);
    if (recap.meals > 0) return { ...recap, kind: 'recap', streak: 0 };
  }
  const now = summarizeMonth(cooks, month, weekStart);
  return now.meals > 0 ? { ...now, kind: 'now', streak: weekStreak(cooks, today, weekStart) } : null;
}

export type MonthCook<R> = Cook & { photo_url: string | null; recipe: R | null };

export type MonthDish<R> = {
  /** Null: recipes deleted since, together. */
  recipe: R | null;
  times: number;
  lastCookedAt: string;
  /** The cook's own photo from that month, the latest. */
  photo: string | null;
};

/** The month's cooks, newest first, as dishes: one line a recipe, and one at the end for the deleted ones. */
export function monthDishes<R extends { id: string }>(cooks: MonthCook<R>[]): MonthDish<R>[] {
  const dishes = new Map<string | null, MonthDish<R>>();
  for (const cook of cooks) {
    const key = cook.recipe?.id ?? null;
    const dish = dishes.get(key);
    if (dish) {
      dish.times += 1;
      dish.photo ??= cook.photo_url;
    } else {
      dishes.set(key, { recipe: cook.recipe, times: 1, lastCookedAt: cook.cooked_at, photo: cook.photo_url });
    }
  }
  const deleted = dishes.get(null);
  return [...[...dishes.values()].filter((dish) => dish.recipe), ...(deleted ? [{ ...deleted, photo: null }] : [])];
}

/** "November", in the app's language, ready to start a line with. */
export function monthName(month: Month, language: string): string {
  const [year, number] = month.split('-').map(Number);
  const date = new Date(year, number - 1, 15);
  let name: string;
  try {
    name = new Intl.DateTimeFormat(language, { month: 'long' }).format(date);
  } catch {
    name = new Intl.DateTimeFormat('en', { month: 'long' }).format(date);
  }
  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
}

/** The card's two lines: "This month: 8 meals cooked" and "5 for the first time · 3 weeks in a row". */
export function cookMonthText(card: CookMonthCard, t: TFunction, language: string): { title: string; line: string } {
  const meals = t('cookMonth.meals', { count: card.meals });
  const line = [
    card.firstTime > 0 ? t('cookMonth.firstTime', { count: card.firstTime }) : '',
    card.streak > 0 ? t('cookMonth.streak', { count: card.streak }) : '',
  ].filter(Boolean);
  return {
    title: card.kind === 'now' ? t('cookMonth.thisMonth', { meals }) : t('cookMonth.recap', { month: monthName(card.month, language), meals }),
    line: line.join(' · ') || t('cookMonth.see'),
  };
}

/** "Best week: Dec 6 – Dec 12, 4 meals cooked", or empty. */
export function bestWeekText({ bestWeek }: Pick<MonthSummary, 'bestWeek'>, t: TFunction, language: string): string {
  if (!bestWeek) return '';
  const day = (value: string) => formatCookedDate(`${value}T12:00:00`, language);
  const range = bestWeek.from === bestWeek.to ? day(bestWeek.from) : `${day(bestWeek.from)} – ${day(bestWeek.to)}`;
  return t('cookMonth.bestWeek', { range, meals: t('cookMonth.meals', { count: bestWeek.meals }) });
}
