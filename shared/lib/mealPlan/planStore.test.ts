import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { MealPlanEntry } from '../../types/mealPlan';
import type { Recipe } from '../../types/recipe';
import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from '../kitchenProfile';

const server = vi.hoisted(() => ({
  fetchMealPlan: vi.fn(),
  updateMealPlanEntry: vi.fn(),
  deleteMealPlanEntries: vi.fn(),
  saveMealPlanMeals: vi.fn(),
  fetchCloudKitchenProfile: vi.fn(),
  fetchHubCards: vi.fn(),
  claimHubCard: vi.fn(),
}));
vi.mock('../supabase/mealPlan', () => server);
vi.mock('../supabase/kitchen', () => server);
vi.mock('../supabase/cookingHub', () => server);

import type { FillRequest } from './planner';
import { createPlanStore } from './planStore';

const DAY = '2026-11-30';
const recipe = (id: string, ingredient = 'onion') =>
  ({ id, title: id, servings: 2, ingredients: [{ name: ingredient }], instructions: [], tags: ['dinner'] }) as unknown as Recipe;
const entry = (id: string, more: Partial<MealPlanEntry> = {}): MealPlanEntry => ({
  id,
  date: DAY,
  meal: 'dinner',
  recipeId: 'r1',
  leftoverOf: null,
  servings: 2,
  locked: false,
  cookedAt: null,
  ...more,
});
const kitchen = (more: Partial<KitchenProfile> = {}): KitchenProfile => ({ ...EMPTY_KITCHEN_PROFILE, ...more });
const request = (mode: FillRequest['mode']): FillRequest => ({ days: [DAY], meals: ['dinner'], mode, useHub: false, leftovers: false, adjust: {} });
const slot = { date: DAY, meal: 'dinner' as const };
// Enough of them for the Library to carry the plan alone.
const recipes = Array.from({ length: 20 }, (_, index) => recipe(`r${index + 1}`));
const cook = { recipes, homeNames: [], language: 'en' };
const offline = new TypeError('Failed to fetch');

let rows: MealPlanEntry[];
beforeEach(() => {
  for (const mock of Object.values(server)) mock.mockReset().mockResolvedValue(undefined);
  rows = [entry('a'), entry('b', { date: '2026-12-01', meal: 'lunch', leftoverOf: 'a' })];
  server.fetchMealPlan.mockImplementation(async () => rows);
  server.fetchCloudKitchenProfile.mockResolvedValue(kitchen());
  server.fetchHubCards.mockResolvedValue({ cards: [] });
  // An upsert: a meal that is there keeps its row.
  server.saveMealPlanMeals.mockImplementation(async (_user: string, meals: MealPlanEntry[]) => {
    const saved = meals.map((meal) => entry(rows.find((row) => row.date === meal.date && row.meal === meal.meal)?.id ?? 'made', { ...meal, leftoverOf: null }));
    rows = [...rows.filter((row) => !saved.some((other) => other.id === row.id)), ...saved];
    return saved;
  });
  server.deleteMealPlanEntries.mockImplementation(async (ids: string[]) => {
    rows = rows.filter((row) => !ids.includes(row.id) && !ids.includes(row.leftoverOf ?? ''));
  });
});

async function openWeek() {
  const plan = createPlanStore('me', DAY, '2026-12-06');
  await plan.refresh();
  return plan;
}
const at = (plan: { get: () => MealPlanEntry[] | null }) => plan.get()?.map((row) => `${row.id}:${row.recipeId}`);

describe('createPlanStore', () => {
  it('locks a meal at once, and unlocks it when saving fails, leaving other changes alone', async () => {
    const plan = await openWeek();
    server.updateMealPlanEntry.mockRejectedValueOnce(offline);
    const lock = plan.change('a', { locked: true });
    const cooked = plan.change('b', { cookedAt: 'now' });
    expect(plan.get()).toMatchObject([{ locked: true }, { cookedAt: 'now' }]);
    await expect(lock).rejects.toBe(offline);
    await cooked;
    expect(plan.get()).toMatchObject([{ locked: false }, { cookedAt: 'now' }]);
  });

  it('removes a meal with its leftovers at once, and brings both back when that fails', async () => {
    const plan = await openWeek();
    server.deleteMealPlanEntries.mockRejectedValueOnce(offline);
    const remove = plan.remove('a');
    expect(plan.get()).toEqual([]);
    await expect(remove).rejects.toBe(offline);
    expect(at(plan)).toEqual(['a:r1', 'b:r1']);
  });

  it('a failed reload keeps the week that is there', async () => {
    const plan = await openWeek();
    server.fetchMealPlan.mockRejectedValueOnce(offline);
    await expect(plan.refresh()).rejects.toBe(offline);
    expect(at(plan)).toEqual(['a:r1', 'b:r1']);
  });

  it('shows a swapped meal before it is saved, then keeps it', async () => {
    const plan = await openWeek();
    const onShown = vi.fn();
    let answer = (_kitchen: KitchenProfile) => undefined as void;
    server.fetchCloudKitchenProfile.mockReturnValue(new Promise<KitchenProfile>((resolve) => (answer = resolve)));
    const swap = plan.fill(request('reshuffle'), cook, { onlySlot: slot, exclude: ['r1'], known: kitchen(), onShown });
    await vi.waitFor(() => expect(onShown).toHaveBeenCalled());
    expect(server.saveMealPlanMeals).not.toHaveBeenCalled();
    const shown = at(plan);
    expect(shown).toHaveLength(1);
    expect(shown).not.toEqual(['a:r1']);
    answer(kitchen());
    expect(await swap).toMatchObject({ filled: 1, empty: 0 });
    expect(at(plan)).toEqual(shown);
    // The old dinner's leftovers went with it.
    expect(server.deleteMealPlanEntries).toHaveBeenCalledWith(['b']);
  });

  it('puts the old meal back when the swap cannot be saved', async () => {
    const plan = await openWeek();
    server.fetchCloudKitchenProfile.mockRejectedValue(offline);
    await expect(plan.fill(request('reshuffle'), cook, { onlySlot: slot, exclude: ['r1'], known: kitchen() })).rejects.toBe(offline);
    expect(at(plan)).toEqual(['a:r1', 'b:r1']);
    expect(server.saveMealPlanMeals).not.toHaveBeenCalled();
  });

  it('picks again when the allergies changed since the app read them: only a meal checked against them is saved', async () => {
    const plan = await openWeek();
    server.fetchCloudKitchenProfile.mockResolvedValue(kitchen({ otherAllergies: ['walnut'] }));
    const library = [...Array.from({ length: 19 }, (_, index) => recipe(`bad${index}`, 'walnut')), recipe('good')];
    await plan.fill(request('reshuffle'), { ...cook, recipes: library }, { onlySlot: slot, exclude: ['r1'], known: kitchen() });
    expect(server.saveMealPlanMeals.mock.calls.flatMap(([, meals]) => (meals as MealPlanEntry[]).map((meal) => meal.recipeId))).toEqual(['good']);
    expect(at(plan)).toEqual(['a:good']);
  });

  it('takes the guess away again when nothing fits the new allergies, even if the week cannot be read then', async () => {
    const plan = await openWeek();
    server.fetchCloudKitchenProfile.mockResolvedValue(kitchen({ otherAllergies: ['walnut'] }));
    server.fetchMealPlan.mockRejectedValue(offline);
    const library = Array.from({ length: 20 }, (_, index) => recipe(`bad${index}`, 'walnut'));
    const onShown = vi.fn();
    await plan.fill(request('reshuffle'), { ...cook, recipes: library }, { onlySlot: slot, exclude: ['r1'], known: kitchen(), onShown });
    expect(onShown).toHaveBeenCalled();
    expect(at(plan)?.some((row) => row.includes('bad'))).toBe(false);
  });

  it('a meal just put in an empty slot can be removed before its save answers', async () => {
    rows = [];
    const plan = await openWeek();
    const onShown = vi.fn();
    const fill = plan.fill(request('fill'), cook, { onlySlot: slot, known: kitchen(), onShown });
    await vi.waitFor(() => expect(onShown).toHaveBeenCalled());
    const remove = plan.remove(plan.get()![0].id);
    expect(plan.get()).toEqual([]);
    await Promise.all([fill, remove]);
    expect(server.deleteMealPlanEntries).toHaveBeenLastCalledWith(['made']);
    expect(plan.get()).toEqual([]);
  });

  it('holds a filled week back until the sheet has closed', async () => {
    const plan = await openWeek();
    let show = () => undefined as void;
    await plan.fill(request('reshuffle'), cook, { exclude: ['r1'], showWhen: (run) => (show = run) });
    expect(at(plan)).toEqual(['a:r1', 'b:r1']);
    show();
    expect(at(plan)).not.toContain('a:r1');
  });
});
