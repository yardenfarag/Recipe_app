import { describe, expect, it } from 'vitest';

import type { MealPlanEntry, PlanMeal } from '../../types/mealPlan';
import { planGapFor, type PlanGapInput } from './planGap';

// Thursday 26 November 2026, 3 pm.
const NOW = new Date(2026, 10, 26, 15, 0);
const DAYS = ['2026-11-26', '2026-11-27', '2026-11-28'];
const MEALS: PlanMeal[] = ['breakfast', 'lunch', 'dinner'];

function entry(date: string, meal: PlanMeal, patch: Partial<MealPlanEntry> = {}): MealPlanEntry {
  return { id: `${date}-${meal}`, date, meal, recipeId: 'r', leftoverOf: null, servings: 2, locked: false, cookedAt: null, ...patch };
}

const input = (patch: Partial<PlanGapInput> = {}): PlanGapInput => ({
  entries: [entry('2026-11-27', 'dinner')],
  days: DAYS,
  meals: MEALS,
  diets: [],
  now: NOW,
  ...patch,
});

const pasta = { tags: ['pasta', 'dinner'], diets: null };

describe('planGapFor', () => {
  it('never offers a treat for a pet, however it is tagged (PIN-243)', () => {
    expect(planGapFor({ ...pasta, treat_for: ['dog'] }, input())).toBeNull();
    expect(planGapFor({ ...pasta, treat_for: null }, input())).not.toBeNull();
  });

  it('offers tonight’s dinner when it is free and there is still time', () => {
    expect(planGapFor(pasta, input())).toEqual({ date: '2026-11-26', meal: 'dinner' });
  });

  it('skips meals of today that are too late to plan, and meals already planned', () => {
    const evening = new Date(2026, 10, 26, 20, 0);
    // Pasta is a dinner. Tonight is too late and Friday's dinner is taken, so Saturday's.
    expect(planGapFor(pasta, input({ now: evening }))).toEqual({ date: '2026-11-28', meal: 'dinner' });
    expect(planGapFor({ tags: ['salad'], diets: null }, input({ now: evening }))).toEqual({ date: '2026-11-27', meal: 'lunch' });
    expect(planGapFor(pasta, input({ entries: [entry('2026-11-26', 'dinner'), entry('2026-11-27', 'dinner')] }))).toEqual({
      date: '2026-11-28',
      meal: 'dinner',
    });
  });

  it('counts leftovers as a planned meal', () => {
    const entries = [entry('2026-11-26', 'dinner', { leftoverOf: 'x' }), entry('2026-11-27', 'dinner')];
    expect(planGapFor(pasta, input({ entries }))).toEqual({ date: '2026-11-28', meal: 'dinner' });
  });

  it('only offers a meal the recipe suits and the cook plans', () => {
    const pancakes = { tags: ['breakfast', 'pancakes'], diets: null };
    expect(planGapFor(pancakes, input())).toEqual({ date: '2026-11-27', meal: 'breakfast' });
    expect(planGapFor(pancakes, input({ meals: ['lunch', 'dinner'] }))).toBeNull();
    const cookies = { tags: ['dessert', 'cookies'], diets: null };
    expect(planGapFor(cookies, input())).toBeNull();
    expect(planGapFor(cookies, input({ meals: [...MEALS, 'snack_pm'] }))).toEqual({ date: '2026-11-26', meal: 'snack_pm' });
  });

  it('leaves out a recipe known to miss one of the cook’s strict diets, not an unchecked one', () => {
    expect(planGapFor({ tags: ['dinner'], diets: ['gluten_free'] }, input({ diets: ['vegetarian'] }))).toBeNull();
    expect(planGapFor({ tags: ['dinner'], diets: ['vegetarian'] }, input({ diets: ['vegetarian', 'low_carb'] }))).toEqual({
      date: '2026-11-26',
      meal: 'dinner',
    });
    expect(planGapFor({ tags: ['dinner'], diets: null }, input({ diets: ['vegan'] }))).toEqual({ date: '2026-11-26', meal: 'dinner' });
  });

  it('offers nothing to a cook with nothing planned this week, or when every meal is taken', () => {
    expect(planGapFor(pasta, input({ entries: [] }))).toBeNull();
    const full = DAYS.flatMap((date) => MEALS.map((meal) => entry(date, meal)));
    expect(planGapFor(pasta, input({ entries: full }))).toBeNull();
  });
});
