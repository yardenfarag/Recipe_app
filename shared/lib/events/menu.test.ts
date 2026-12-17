import { describe, expect, it } from 'vitest';

import type { CookEvent, EventDish, EventNeed } from '../../types/event';
import type { RecipeCourse } from '../../types/recipe';
import type { RecipeAppliance } from '../appliances';
import { amountFor, portionsFor } from './amounts';
import { allCandidates, candidateFromHub, candidateFromLibrary, menuChanges, pickMenu, viewMenu, type EventCandidate } from './menu';
import { cleanNeeds, fitsNeed, suitedDiets } from './needs';

const OVEN: RecipeAppliance[] = [{ key: 'oven', required: true, steps: [1], origin: 'source' }];
const TITLES = ['Lentil', 'Pumpkin', 'Beetroot', 'Carrot', 'Fennel', 'Cabbage', 'Leek', 'Squash', 'Turnip', 'Radish', 'Celery', 'Okra'];
let made = 0;

/** A recipe checked for everything, with nothing in it, unless told otherwise. */
function dish(key: string, courses: RecipeCourse[], patch: Partial<EventCandidate> = {}): EventCandidate {
  made += 1;
  return {
    key,
    source: 'hub',
    id: key,
    title: `${TITLES[made % TITLES.length]} ${key}`,
    imageUrl: 'https://example.com/p.jpg',
    diets: ['vegan', 'vegetarian', 'pescatarian', 'dairy_free', 'gluten_free', 'kosher', 'halal'],
    contains: [],
    names: [`${key} food`],
    namesInAppLanguage: true,
    courses,
    appliances: [],
    minutes: 30,
    servings: 4,
    tags: [],
    favorite: false,
    saves: 0,
    urls: [`https://example.com/${key}`],
    ...patch,
  };
}
const meat = { diets: ['dairy_free', 'gluten_free', 'kosher', 'halal'], names: ['beef'] };
const dairy = { diets: ['vegetarian', 'pescatarian', 'gluten_free', 'kosher', 'halal'], contains: ['milk'], names: ['cream'] };
const nuts: EventNeed = { kind: 'allergy', key: 'tree_nuts', guests: null };
const oneVegan: EventNeed = { kind: 'diet', key: 'vegan', guests: 1 };
const kosher: EventNeed = { kind: 'diet', key: 'kosher', guests: null };

const pick = (candidates: EventCandidate[], wanted: RecipeCourse[], needs: EventNeed[] = [], more: Partial<Parameters<typeof pickMenu>[0]> = {}) =>
  pickMenu({ event: { people: 8, needs, missingAppliances: [] }, candidates, kept: [], wanted, seed: 's', ...more });
const keys = (result: ReturnType<typeof pickMenu>) => result.picked.map((picked) => picked.candidate.key);

describe('fitsNeed', () => {
  it('takes the stricter label when they disagree', () => {
    const creamy = dish('c:1', ['main'], { diets: ['dairy_free', 'vegan'], contains: ['milk'] });
    expect(fitsNeed(creamy, { kind: 'diet', key: 'dairy_free', guests: null })).toBe('no');
    expect(fitsNeed(creamy, oneVegan)).toBe('no');
    // The check found no milk, but didn't call it dairy-free either.
    expect(fitsNeed(dish('c:2', ['main'], { diets: [], contains: [] }), { kind: 'allergy', key: 'milk', guests: null })).toBe('no');
    // Neither label, but the ingredient list says it.
    expect(fitsNeed(dish('c:3', ['main'], { names: ['walnuts'] }), nuts)).toBe('no');
  });

  it('keeps meat from a guest who can’t have it, also typed in Hebrew', () => {
    const [noMeat] = cleanNeeds([{ kind: 'other', key: 'בשר' }], 8);
    expect(noMeat).toEqual({ kind: 'allergy', key: 'meat', guests: null });
    const fish = { diets: ['pescatarian'], contains: ['fish'], names: ['salmon'] };
    expect(fitsNeed(dish('c:6', ['main'], fish), noMeat)).toBe('yes');
    expect(fitsNeed(dish('c:7', ['main'], meat), noMeat)).toBe('no');
    // Labelled pescatarian, but the ingredient list says it.
    expect(fitsNeed(dish('c:8', ['main'], { ...fish, names: ['flank steak'] }), noMeat)).toBe('no');
  });

  it('says when nobody has checked', () => {
    expect(fitsNeed(dish('r:1', ['main'], { contains: null }), nuts)).toBe('unknown');
    expect(fitsNeed(dish('r:2', ['main'], { diets: null }), oneVegan)).toBe('unknown');
  });

  it('looks for a typed allergy in the ingredient names', () => {
    const kiwi: EventNeed = { kind: 'other', key: 'kiwi', guests: null };
    expect(fitsNeed(dish('c:4', ['dessert'], { names: ['kiwi'] }), kiwi)).toBe('no');
    expect(fitsNeed(dish('c:5', ['dessert']), kiwi)).toBe('yes');
  });

  it('never calls a recipe free of a typed allergy when its words are in another language', () => {
    const kiwi: EventNeed = { kind: 'other', key: 'קיווי', guests: null };
    const salad = {
      id: '1', title: 'Fruit salad', image_url: undefined, ingredients: [{ name: 'kiwi', quantity: 2, unit: '' }], tags: [], courses: ['dessert' as const], diets: [], contains: [],
      appliances: [], estimated_time_minutes: 10, servings: 4, save_count: 0, original_url: 'https://example.com/1', canonical_url: '', source_language: 'en',
    } as unknown as Parameters<typeof candidateFromHub>[0];
    // No translation, or none read yet.
    expect(fitsNeed(candidateFromHub(salad), kiwi)).toBe('unknown');
    expect(fitsNeed(candidateFromHub({ ...salad, app_names: null }), kiwi)).toBe('unknown');
    expect(fitsNeed(candidateFromHub({ ...salad, app_names: ['קיווי'] }), kiwi)).toBe('no');
    expect(fitsNeed(candidateFromHub({ ...salad, app_names: ['תות'] }), kiwi)).toBe('yes');
    expect(keys(pick([candidateFromHub(salad)], ['dessert'], [kiwi]))).toEqual([]);

    const own = { id: 'r', title: 'Fruit salad', ingredients: [{ name: 'kiwi', quantity: 2, unit: '' }], instructions: [], servings: 4 } as unknown as Parameters<typeof candidateFromLibrary>[0];
    expect(fitsNeed(candidateFromLibrary(own, 'he', null), kiwi)).toBe('unknown');
    expect(fitsNeed(candidateFromLibrary(own, 'en', null), { ...kiwi, key: 'kiwi' } as EventNeed)).toBe('no');
    expect(fitsNeed(candidateFromLibrary(own, 'en', null), { ...kiwi, key: 'mango' } as EventNeed)).toBe('yes');
  });
});

describe('cleanNeeds', () => {
  it('keeps each need once, and treats "all of them" as everyone', () => {
    expect(
      cleanNeeds([{ kind: 'allergy', key: 'eggs', guests: 6 }, { kind: 'allergy', key: 'eggs' }, { kind: 'diet', key: 'vegan', guests: 2 }, { kind: 'diet', key: 'healthier' }, { kind: 'other', key: 'cashews', guests: 1 }, null], 6),
    ).toEqual([
      { kind: 'allergy', key: 'eggs', guests: null },
      { kind: 'diet', key: 'vegan', guests: 2 },
      { kind: 'allergy', key: 'tree_nuts', guests: 1 },
    ]);
  });
});

describe('pickMenu', () => {
  it('never loosens an allergy to fill the menu, and leaves out what nobody checked', () => {
    const result = pick(
      [dish('c:nutty', ['main'], { contains: ['tree_nuts'] }), dish('r:unchecked', ['main'], { contains: null, source: 'library', favorite: true }), dish('c:fine', ['main'])],
      ['main', 'main'],
      [nuts],
    );
    expect(keys(result)).toEqual(['c:fine']);
    expect(result.missing).toEqual(['main']);
  });

  it('gives the one vegan guest something in every course, and leaves the rest open', () => {
    const result = pick(
      [
        ...['c:s1', 'c:s2', 'c:s3'].map((key) => dish(key, ['starter'], { ...dairy, saves: 5000 })),
        dish('c:vegan-starter', ['starter']),
        ...['c:m1', 'c:m2', 'c:m3'].map((key) => dish(key, ['main'], { ...meat, saves: 5000 })),
        dish('c:vegan-main', ['main']),
        dish('c:cake', ['dessert'], { ...dairy, saves: 5000 }),
        dish('c:sorbet', ['dessert']),
      ],
      ['starter', 'starter', 'main', 'main', 'dessert'],
      [oneVegan],
    );
    expect(keys(result)).toEqual(expect.arrayContaining(['c:vegan-starter', 'c:vegan-main', 'c:sorbet']));
    expect(result.picked).toHaveLength(5);
    expect(result.missing).toEqual([]);
  });

  it('keeps meat and dairy out of the same kosher menu', () => {
    const candidates = [
      dish('c:beef', ['main'], { ...meat, saves: 5000 }),
      dish('c:lasagne', ['main'], { ...dairy, saves: 5000 }),
      dish('c:cheesecake', ['dessert'], { ...dairy, saves: 5000 }),
      dish('c:fruit', ['dessert']),
    ];
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const chosen = keys(pick(candidates, ['main', 'dessert'], [kosher], { seed }));
      expect(chosen).toHaveLength(2);
      expect(chosen.includes('c:beef') && chosen.includes('c:cheesecake')).toBe(false);
    }
    // The host's own beef settles it: no cheesecake, even when that leaves a gap.
    const kept = [{ course: 'main' as const, candidate: candidates[0] }];
    expect(keys(pick(candidates, ['dessert'], [kosher], { kept }))).toEqual(['c:fruit']);
    expect(pick(candidates.slice(0, 3), ['dessert'], [kosher], { kept }).missing).toEqual(['dessert']);
  });

  it('leaves out what the kitchen there can’t make', () => {
    const result = pick([dish('c:roast', ['main'], { appliances: OVEN, saves: 5000 }), dish('c:stew', ['main'])], ['main'], [], {
      event: { people: 8, needs: [], missingAppliances: ['oven'] },
    });
    expect(keys(result)).toEqual(['c:stew']);
  });

  it('has no two dishes that are nearly the same, and not everything in the oven', () => {
    const soups = pick(
      [dish('c:1', ['starter'], { title: 'Easy roasted tomato soup' }), dish('c:2', ['starter'], { title: 'Creamy tomato soup' }), dish('c:3', ['starter'], { title: 'Hummus' })],
      ['starter', 'starter'],
    );
    expect(keys(soups)).toContain('c:3');
    const baked = (key: string) => dish(key, ['main'], { appliances: OVEN, saves: 5000 });
    const mains = pick([baked('c:a'), baked('c:b'), baked('c:c'), dish('c:pan', ['main']), dish('c:salad', ['main'])], ['main', 'main', 'main', 'main']);
    expect(keys(mains)).toEqual(expect.arrayContaining(['c:pan', 'c:salad']));
  });

  it('doesn’t suggest a Hub recipe the host already has', () => {
    const mine = dish('r:1', ['main'], { source: 'library', urls: ['https://a'] });
    expect(allCandidates([mine], [dish('c:1', ['main'], { urls: ['https://a'] }), dish('c:2', ['main'])]).map((c) => c.key)).toEqual(['r:1', 'c:2']);
  });

  it('swaps to something else', () => {
    const candidates = [dish('c:1', ['main']), dish('c:2', ['main'])];
    expect(keys(pick(candidates, ['main'], [], { exclude: ['c:1'] }))).toEqual(['c:2']);
    expect(keys(pick(candidates, ['main'], [], { exclude: ['c:1', 'c:2'] }))).toEqual([]);
  });
});

describe('amounts', () => {
  it('shares a course between its dishes, with enough of the only dish someone can eat', () => {
    expect(portionsFor({ people: 12, dishesInCourse: 1, onlyDishFor: 0 })).toBe(12);
    expect(portionsFor({ people: 12, dishesInCourse: 2, onlyDishFor: 0 })).toBe(8);
    expect(portionsFor({ people: 12, dishesInCourse: 2, onlyDishFor: 6 })).toBe(10);
  });

  it('makes a stew bigger and a cake twice', () => {
    const base = { title: 'Bean stew', tags: [], courses: ['main'] as RecipeCourse[], appliances: [], servings: 4 };
    expect(amountFor(base, 12)).toEqual({ times: 3, batches: 1 });
    expect(amountFor(base, 10)).toEqual({ times: 2.5, batches: 1 });
    expect(amountFor(base, 1)).toEqual({ times: 0.5, batches: 1 });
    expect(amountFor(base, 48)).toEqual({ times: 12, batches: 3 });
    const cake = { ...base, title: 'Chocolate cake', courses: ['dessert'] as RecipeCourse[], appliances: OVEN, servings: 8 };
    expect(amountFor(cake, 9)).toEqual({ times: 1, batches: 1 });
    expect(amountFor(cake, 12)).toEqual({ times: 2, batches: 2 });
  });
});

const row = (id: string, course: RecipeCourse, key: string | null, patch: Partial<EventDish> = {}): EventDish => ({
  id, course, position: 0, title: id, recipeId: key?.startsWith('r:') ? key.slice(2) : null, cardId: key?.startsWith('c:') ? key.slice(2) : null, addedByHost: false, listedAt: null, listedTimes: null, ...patch,
});
const event = (dishes: EventDish[], needs: EventNeed[], courses: Partial<CookEvent['courses']>): Pick<CookEvent, 'people' | 'needs' | 'courses' | 'missingAppliances' | 'dishes'> => ({
  people: 12, needs, dishes, missingAppliances: [], courses: { starter: 0, main: 0, side: 0, dessert: 0, ...courses },
});
const finder = (...candidates: EventCandidate[]) => (key: string) => candidates.find((candidate) => candidate.key === key);

describe('viewMenu', () => {
  it('says what works, and who each dish suits', () => {
    const view = viewMenu(
      event([row('a', 'main', 'c:stew'), row('b', 'main', 'c:beef', { position: 1 }), row('d', 'dessert', 'c:cake')], [nuts, oneVegan], { main: 2, dessert: 1 }),
      finder(dish('c:stew', ['main'], { appliances: OVEN }), dish('c:beef', ['main'], meat), dish('c:cake', ['dessert'], { appliances: OVEN })),
    );
    expect(view.warnings).toEqual([]);
    expect(view.notes).toEqual([{ key: 'everyone', need: nuts }, { key: 'covered', need: oneVegan }, { key: 'bakeAhead' }]);
    expect(view.courses.map(({ course, dishes }) => [course, dishes.map((d) => d.diets)])).toEqual([
      ['main', [['vegan'], ['dairy_free']]],
      ['dessert', [['vegan']]],
    ]);
  });

  it('says when the host’s own dish doesn’t fit, or nobody checked it', () => {
    const view = viewMenu(
      event([row('a', 'main', 'r:pesto', { addedByHost: true }), row('b', 'main', 'r:soup', { addedByHost: true, position: 1 })], [nuts], { main: 2 }),
      finder(dish('r:pesto', ['main'], { contains: ['tree_nuts'] }), dish('r:soup', ['main'], { contains: null })),
    );
    expect(view.notes).toEqual([]);
    expect(view.dishes.map((d) => d.problems)).toEqual([[{ need: nuts, fit: 'no' }], [{ need: nuts, fit: 'unknown' }]]);
  });

  it('doesn’t count a dish nobody should eat as something for a guest', () => {
    const nutty = dish('r:nutty', ['main'], { contains: ['tree_nuts'] });
    const beef = dish('c:beef', ['main'], meat);
    const menu = [row('a', 'main', 'r:nutty', { addedByHost: true }), row('b', 'main', 'c:beef', { position: 1 })];
    const view = viewMenu(event(menu, [nuts, oneVegan], { main: 2 }), finder(nutty, beef));
    expect(view.warnings).toEqual([{ key: 'uncovered', need: oneVegan, courses: ['main'] }]);
    // So the next pick is one they can have.
    const kept = [{ course: 'main' as const, candidate: nutty }];
    expect(keys(pick([beef, dish('c:beans', ['main'])], ['main'], [nuts, oneVegan], { kept }))).toEqual(['c:beans']);
  });

  it('warns about a short course, a hungry guest, and meat with dairy', () => {
    const beef = dish('c:beef', ['main'], meat);
    const cake = dish('c:cake', ['dessert'], dairy);
    const menu = [row('a', 'main', 'c:beef'), row('b', 'dessert', 'c:cake')];
    expect(viewMenu(event(menu, [oneVegan], { main: 1, dessert: 2 }), finder(beef, cake)).warnings).toEqual([
      { key: 'short', course: 'dessert', missing: 1 },
      { key: 'uncovered', need: oneVegan, courses: ['main', 'dessert'] },
    ]);
    expect(viewMenu(event(menu, [kosher], { main: 1, dessert: 1 }), finder(beef, cake)).warnings).toEqual([{ key: 'meatAndDairy' }]);
    expect(viewMenu(event(menu, [kosher], { main: 1, dessert: 1 }), finder(beef, dish('c:cake', ['dessert']))).notes).toEqual([{ key: 'kosher' }]);
  });

  it('keeps the name of a dish whose recipe is gone, and vouches for nothing', () => {
    const view = viewMenu(event([row('Grandma’s soup', 'main', null)], [nuts], { main: 1 }), () => null);
    expect(view.dishes[0]).toMatchObject({ title: 'Grandma’s soup', candidate: null });
    expect(view.notes).toEqual([]);
  });
});

describe('menuChanges', () => {
  it('drops what no longer fits, keeps the host’s own, and asks for the rest', () => {
    const dishes = [row('a', 'main', 'c:nutty'), row('b', 'main', 'r:mine', { addedByHost: true, position: 1 }), row('c', 'side', 'c:rice'), row('d', 'side', 'c:salad', { position: 1 })];
    const find = finder(dish('c:nutty', ['main'], { contains: ['tree_nuts'] }), dish('r:mine', ['main'], { contains: ['tree_nuts'] }), dish('c:rice', ['side']), dish('c:salad', ['side']));
    expect(menuChanges(event(dishes, [nuts], { main: 2, side: 1, dessert: 1 }), find)).toEqual({ drop: ['a', 'd'], wanted: ['main', 'dessert'] });
  });

  it('drops one side of a meat and dairy menu when everyone keeps kosher', () => {
    const dishes = [row('a', 'main', 'c:beef'), row('b', 'side', 'c:ribs'), row('c', 'dessert', 'c:cake')];
    const find = finder(dish('c:beef', ['main'], meat), dish('c:ribs', ['side'], meat), dish('c:cake', ['dessert'], dairy));
    expect(menuChanges(event(dishes, [kosher], { main: 1, side: 1, dessert: 1 }), find)).toEqual({ drop: ['c'], wanted: ['dessert'] });
  });
});

describe('suitedDiets', () => {
  it('names the event’s diets first, and doesn’t say one thing twice', () => {
    expect(suitedDiets(dish('c:1', ['main']), [kosher])).toEqual(['kosher', 'vegan']);
    expect(suitedDiets(dish('c:1', ['main'], meat), [])).toEqual(['dairy_free']);
    expect(suitedDiets(dish('c:1', ['main'], { diets: null }), [kosher])).toEqual([]);
  });
});
