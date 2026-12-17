/**
 * A new Snap fills a gap in the plan (PIN-195): the first empty meal of this week that a just-saved recipe suits, to
 * offer "Add to Thursday · Dinner" on it. Only for a cook who plans: a week with nothing planned has no gaps, just
 * an empty plan, and isn't offered.
 */
import { isPetTreat } from '../petTreats';
import { fetchCloudKitchenProfile } from '../supabase/kitchen';
import { fetchMealPlan, fetchMealPlanPrefs } from '../supabase/mealPlan';
import type { MealPlanEntry, PlanMeal } from '../../types/mealPlan';
import type { Recipe } from '../../types/recipe';
import { mealKindOf, STRICT_DIETS } from './fillWeek';
import { mealFit } from './mealKinds';
import { mealsOfDay, parsePlanDate, planningWeeks, plannableDays, toPlanDate, type WeekStart } from './week';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export type PlanGap = { date: string; meal: PlanMeal };

/** Today, a meal is offered only before this hour on the cook's clock: dinner at 9 pm is too late to plan. */
const TODAY_BEFORE: Record<PlanMeal, number> = { breakfast: 10, snack_am: 11, lunch: 14, snack_pm: 17, dinner: 19 };

/** Within a day, the meal a new recipe goes to first: a new main dish is most likely tonight's dinner. */
const OFFER_ORDER: readonly PlanMeal[] = ['dinner', 'lunch', 'breakfast', 'snack_pm', 'snack_am'];

export type PlanGapInput = {
  /** This week's planned meals. */
  entries: MealPlanEntry[];
  /** The days still to come this week, today first (plannableDays). */
  days: string[];
  /** The meals the cook plans (mealsOfDay of their plan settings). */
  meals: PlanMeal[];
  /** The cook's diets (kitchen profile). */
  diets: string[];
  now: Date;
};

/**
 * The first empty meal the recipe suits, day by day from today, or null. It must suit the meal (its tags, as the
 * planner reads them) and not be known to miss one of the cook's strict diets (vegetarian, halal…). A recipe whose
 * diets aren't checked yet isn't held back, as in the planner. A treat for a pet is no meal.
 */
export function planGapFor(recipe: Pick<Recipe, 'tags' | 'diets' | 'treat_for'>, input: PlanGapInput): PlanGap | null {
  if (input.entries.length === 0 || isPetTreat(recipe)) return null;
  const known = recipe.diets;
  if (known && input.diets.some((diet) => STRICT_DIETS.has(diet) && !known.includes(diet))) return null;

  const kinds = new Set(mealFit(recipe.tags).kinds);
  const taken = new Set(input.entries.map((entry) => `${entry.date}|${entry.meal}`));
  const today = toPlanDate(input.now);
  const hour = input.now.getHours();
  const meals = OFFER_ORDER.filter((meal) => input.meals.includes(meal) && kinds.has(mealKindOf(meal)));

  for (const date of input.days) {
    if (date < today) continue;
    for (const meal of meals) {
      if (date === today && hour >= TODAY_BEFORE[meal]) continue;
      if (!taken.has(`${date}|${meal}`)) return { date, meal };
    }
  }
  return null;
}

/** A gap found for a just-saved recipe, with the servings to plan it for (the cook's usual number). */
export type FoundPlanGap = PlanGap & { servings: number };

/**
 * Reads this week's plan, the plan settings and the cook's diets, and finds the gap a just-saved recipe fits. Null
 * when there is none, or anything couldn't be read: the offer is a nicety, never an error.
 */
export async function findPlanGap(
  userId: string,
  recipe: Pick<Recipe, 'tags' | 'diets' | 'treat_for' | 'servings'>,
  weekStart: WeekStart,
  now = new Date(),
): Promise<FoundPlanGap | null> {
  const today = toPlanDate(now);
  const { thisWeek } = planningWeeks(today, weekStart);
  const days = plannableDays(thisWeek, today);
  if (days.length === 0 || isPetTreat(recipe)) return null;
  try {
    const [entries, prefs, kitchen] = await Promise.all([
      fetchMealPlan(thisWeek.days[0], thisWeek.days[6]),
      fetchMealPlanPrefs(userId),
      fetchCloudKitchenProfile(userId),
    ]);
    const gap = planGapFor(recipe, {
      entries,
      days,
      meals: mealsOfDay(prefs.meals, prefs.snacksPerDay),
      diets: kitchen.diets ?? [],
      now,
    });
    if (!gap) return null;
    const servings = kitchen.defaultServings || (recipe.servings > 0 ? recipe.servings : 2);
    return { ...gap, servings: Math.min(48, servings) };
  } catch {
    return null;
  }
}

/** The meal on the button: "Tonight", "Today · Lunch", "Thursday · Dinner". */
export function planGapSlot(gap: PlanGap, now: Date, t: Translate, language: string): string {
  const meal = t(`plan.meals.${gap.meal}`);
  if (gap.date === toPlanDate(now)) return gap.meal === 'dinner' ? t('plan.tonight') : `${t('plan.today')} · ${meal}`;
  const day = new Intl.DateTimeFormat(language, { weekday: 'long' }).format(parsePlanDate(gap.date));
  return `${day} · ${meal}`;
}
