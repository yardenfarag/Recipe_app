import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CookEvent, EventDetails, EventDish } from '../../types/event';
import type { Recipe, RecipeCourse } from '../../types/recipe';
import type { EventCard } from './menu';

const server = vi.hoisted(() => ({
  fetchEvents: vi.fn(),
  insertEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
  saveEventDishes: vi.fn(),
  markDishesListed: vi.fn(),
  fetchEventCards: vi.fn(),
  fetchEventCardsById: vi.fn(),
  inLanguage: vi.fn(),
  fetchRecipeAllergens: vi.fn(),
  shareEvent: vi.fn(),
}));
vi.mock('../supabase/events', () => server);

import { createEventStore } from './eventStore';

const TITLES = ['Lentil soup', 'Beetroot salad', 'Pumpkin bake', 'Carrot curry', 'Fennel stew', 'Cabbage rolls'];
const card = (id: string, course: RecipeCourse, more: Partial<EventCard> = {}): EventCard => ({
  id,
  title: TITLES[Number(id) % TITLES.length],
  image_url: 'https://example.com/p.jpg',
  ingredients: [{ name: 'salt', quantity: 1, unit: 'tsp' }],
  tags: [],
  courses: [course],
  diets: ['vegan', 'vegetarian'],
  contains: [],
  appliances: [],
  estimated_time_minutes: 30,
  servings: 4,
  save_count: 0,
  original_url: `https://example.com/${id}`,
  canonical_url: '',
  source_language: 'en',
  ...more,
});

const details: EventDetails = {
  name: 'Friday dinner',
  date: '2026-12-18',
  people: 8,
  needs: [],
  courses: { starter: 0, main: 1, side: 0, dessert: 0 },
  missingAppliances: [],
};
const dish = (id: string, more: Partial<EventDish> = {}): EventDish => ({
  id,
  course: 'main',
  position: 0,
  title: id,
  recipeId: null,
  cardId: null,
  addedByHost: false,
  listedAt: null,
  listedTimes: null,
  ...more,
});
const event = (more: Partial<CookEvent> = {}): CookEvent => ({ ...details, id: 'e', dishes: [], share: null, ...more });
const kitchen = { recipes: [] as Recipe[], language: 'en' };

beforeEach(() => {
  for (const mock of Object.values(server)) mock.mockReset().mockResolvedValue(undefined);
  server.fetchEvents.mockResolvedValue([event()]);
  server.fetchEventCards.mockResolvedValue([card('1', 'main'), card('2', 'main'), card('3', 'main')]);
  server.fetchEventCardsById.mockResolvedValue([]);
  server.fetchRecipeAllergens.mockResolvedValue({});
  server.inLanguage.mockImplementation(async (cards: EventCard[]) => cards);
});

async function open(...events: CookEvent[]) {
  if (events.length > 0) server.fetchEvents.mockResolvedValue(events);
  const store = createEventStore('me');
  await store.refresh();
  return store;
}

describe('a new event', () => {
  it('is there at once, and goes away again when it could not be saved', async () => {
    const store = await open();
    let fail = (_: Error) => {};
    server.insertEvent.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    const creating = store.create({ ...details, name: 'Holiday lunch' });
    expect(store.get()?.map((one) => one.name)).toEqual(['Friday dinner', 'Holiday lunch']);
    fail(Object.assign(new Error('no'), { code: '42501' }));
    await expect(creating).rejects.toThrow('no');
    expect(store.get()?.map((one) => one.name)).toEqual(['Friday dinner']);
  });
});

describe('fill', () => {
  it('puts in as many dishes as the courses ask for, and saves them', async () => {
    const store = await open(event({ courses: { starter: 0, main: 2, side: 0, dessert: 0 } }));
    expect(await store.fill('e', kitchen)).toEqual({ added: 2, missing: [] });
    const dishes = store.find('e')!.dishes;
    expect(dishes.map((one) => [one.course, one.position])).toEqual([['main', 0], ['main', 1]]);
    expect(server.saveEventDishes).toHaveBeenCalledWith('e', dishes, []);
  });

  it('says which courses stay short instead of loosening an allergy', async () => {
    server.fetchEventCards.mockResolvedValue([card('1', 'main', { contains: ['tree_nuts'] })]);
    const store = await open(event({ needs: [{ kind: 'allergy', key: 'tree_nuts', guests: null }] }));
    expect(await store.fill('e', kitchen)).toEqual({ added: 0, missing: ['main'] });
    expect(server.saveEventDishes).not.toHaveBeenCalled();
  });

  it('keeps the host’s own dishes when it starts over', async () => {
    const mine = dish('mine', { addedByHost: true, cardId: '2' });
    const picked = dish('picked', { position: 1, cardId: '1' });
    const store = await open(event({ courses: { starter: 0, main: 2, side: 0, dessert: 0 }, dishes: [mine, picked] }));
    server.fetchEventCardsById.mockResolvedValue([card('1', 'main'), card('2', 'main')]);
    await store.fill('e', kitchen, { again: true });
    const dishes = store.find('e')!.dishes;
    expect(dishes[0]).toEqual(mine);
    expect(dishes.map((one) => one.cardId)).toEqual(['2', '3']);
    expect(server.saveEventDishes.mock.calls[0][2]).toEqual(['picked']);
  });

  it('changes nothing when the allergens could not be read', async () => {
    server.fetchRecipeAllergens.mockRejectedValue(new Error('offline'));
    const store = await open();
    await expect(store.fill('e', kitchen)).rejects.toThrow('offline');
    expect(store.find('e')!.dishes).toEqual([]);
  });
});

const mine = (id: string, more: Partial<Recipe> = {}) =>
  ({ id, title: `Mine ${id}`, ingredients: [{ name: 'salt', quantity: 1, unit: 'tsp' }], instructions: [], servings: 4, tags: [], courses: ['main'], diets: [], ...more }) as unknown as Recipe;
const nuts = { kind: 'allergy' as const, key: 'tree_nuts' as const, guests: null };

describe('what the host’s own recipes contain', () => {
  it('is read again for every pick: they may have changed one', async () => {
    server.fetchEventCards.mockResolvedValue([]);
    server.fetchRecipeAllergens.mockResolvedValue({ pasta: [] });
    const store = await open(event({ needs: [nuts] }));
    const host = { recipes: [mine('pasta')], language: 'en' };
    expect((await store.fill('e', host)).added).toBe(1);
    // Edited: nobody has checked it any more.
    server.fetchRecipeAllergens.mockResolvedValue({});
    expect(await store.fill('e', host)).toEqual({ added: 0, missing: ['main'] });
    expect(store.find('e')!.dishes).toEqual([]);
  });

  it('is read again when an event is looked at again', async () => {
    const store = await open();
    server.fetchRecipeAllergens.mockResolvedValue({ pasta: [] });
    await store.readRecipes([], 'en');
    server.fetchRecipeAllergens.mockResolvedValue({});
    await store.readRecipes([], 'en');
    expect(store.recipes.get().allergens).toEqual({});
  });
});

describe('a Library that could not be read to the end', () => {
  const menu = event({ courses: { starter: 0, main: 2, side: 0, dessert: 0 }, dishes: [dish('a', { recipeId: 'far' })] });

  it('never costs the menu a dish', async () => {
    const store = await open(menu);
    await expect(store.fill('e', { ...kitchen, complete: false })).rejects.toThrow();
    expect(store.find('e')!.dishes).toHaveLength(1);
    expect(server.saveEventDishes).not.toHaveBeenCalled();
  });

  it('is not needed when every dish is known', async () => {
    const store = await open(menu);
    expect((await store.fill('e', { recipes: [mine('far')], language: 'en', complete: false })).added).toBe(1);
  });
});

describe('the app language', () => {
  it('changes the names of Hub dishes already read', async () => {
    const store = await open();
    server.fetchEventCardsById.mockImplementation(async (ids: string[], language: string) => ids.map((id) => card(id, 'main', { display_title: `${id} ${language}` })));
    const dishes = [dish('a', { cardId: '1' })];
    await store.readRecipes(dishes, 'en');
    await store.readRecipes(dishes, 'he');
    expect(store.recipes.get().cards['1'].display_title).toBe('1 he');
    await store.readRecipes(dishes, 'he');
    expect(server.fetchEventCardsById.mock.calls.at(-1)![0]).toEqual([]);
  });

  it('is read into the ingredients before a typed allergy is looked for', async () => {
    server.inLanguage.mockImplementation(async (cards: EventCard[]) => cards.map((one) => ({ ...one, app_names: one.id === '2' ? ['מלח'] : one.id === '3' ? ['קיווי'] : null })));
    const store = await open(event({ needs: [{ kind: 'other', key: 'קיווי', guests: null }], courses: { starter: 0, main: 3, side: 0, dessert: 0 } }));
    expect(await store.fill('e', { ...kitchen, language: 'he' })).toEqual({ added: 1, missing: ['main', 'main'] });
    expect(store.find('e')!.dishes[0].cardId).toBe('2');
  });
});

describe('swap', () => {
  it('never puts one recipe in two places when both are swapped at once', async () => {
    server.fetchEventCards.mockResolvedValue(['1', '2', '3', '4'].map((id) => card(id, 'main', { save_count: Number(id) ** 6 })));
    const store = await open(event({ dishes: [dish('a', { cardId: '1' }), dish('b', { cardId: '2', position: 1 })] }));
    await store.readRecipes(store.find('e')!.dishes, 'en');
    await Promise.all([store.swap('e', 'a', kitchen), store.swap('e', 'b', kitchen)]);
    expect(new Set(store.find('e')!.dishes.map((one) => one.cardId)).size).toBe(2);
  });

  it('does not bring back a dish taken out while it was looking', async () => {
    const store = await open(event({ dishes: [dish('d', { cardId: '1' })] }));
    const swapping = store.swap('e', 'd', kitchen);
    await store.removeDish('e', 'd');
    await swapping;
    expect(store.find('e')!.dishes).toEqual([]);
    expect(server.saveEventDishes.mock.calls).toEqual([['e', [], ['d']]]);
  });

  it('goes through the others before it comes back to one, in the same place', async () => {
    const store = await open(event({ dishes: [dish('d', { cardId: '1', listedAt: '2026-12-01', listedTimes: 2 })] }));
    const seen: (string | null)[] = [];
    for (let i = 0; i < 3; i += 1) {
      expect(await store.swap('e', 'd', kitchen)).toBe(true);
      seen.push(store.find('e')!.dishes[0].cardId);
    }
    expect([...seen.slice(0, 2)].sort()).toEqual(['2', '3']);
    expect(seen[2]).not.toBe(seen[1]);
    // A new recipe is not on the shopping list yet.
    expect(store.find('e')!.dishes).toMatchObject([{ id: 'd', position: 0, listedAt: null, listedTimes: null }]);
    // Asked the Hub once.
    expect(server.fetchEventCards).toHaveBeenCalledTimes(1);
  });

  it('says when nothing else fits', async () => {
    server.fetchEventCards.mockResolvedValue([card('1', 'main')]);
    const store = await open(event({ dishes: [dish('d', { cardId: '1' })] }));
    expect(await store.swap('e', 'd', kitchen)).toBe(false);
    expect(server.saveEventDishes).not.toHaveBeenCalled();
  });

  it('puts the dish back when the swap could not be saved', async () => {
    const store = await open(event({ dishes: [dish('d', { cardId: '1' })] }));
    server.saveEventDishes.mockRejectedValue(Object.assign(new Error('no'), { code: '42501' }));
    await expect(store.swap('e', 'd', kitchen)).rejects.toThrow('no');
    expect(store.find('e')!.dishes[0].cardId).toBe('1');
  });
});

describe('the rest of the menu', () => {
  it('saves an added dish before it takes the same one out', async () => {
    const order: string[] = [];
    let land = () => {};
    server.saveEventDishes.mockImplementation((_: string, added: EventDish[]) => {
      order.push(added.length > 0 ? 'add' : 'remove');
      return added.length > 0 ? new Promise<void>((resolve) => (land = resolve)) : Promise.resolve();
    });
    const store = await open();
    const adding = store.add('e', 'main', mine('r'), 'en');
    const removing = store.removeDish('e', store.find('e')!.dishes[0].id);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(order).toEqual(['add']);
    land();
    await Promise.all([adding, removing]);
    expect(order).toEqual(['add', 'remove']);
  });

  it('asks for one dish fewer once one is taken out', async () => {
    const store = await open(event({ courses: { starter: 0, main: 2, side: 0, dessert: 1 }, dishes: [dish('a', { cardId: '1' }), dish('b', { cardId: '2', position: 1 })] }));
    await store.removeDish('e', 'a');
    expect(store.find('e')!.courses).toEqual({ starter: 0, main: 1, side: 0, dessert: 1 });
    expect(server.saveEventDishes).toHaveBeenCalledWith('e', [], ['a']);
    expect(server.updateEvent.mock.calls[0][1].courses.main).toBe(1);
  });

  it('remembers what is on the shopping list, only for the dishes sent', async () => {
    const store = await open(event({ dishes: [dish('a'), dish('b')] }));
    await store.markListed('e', { a: 2.5 });
    expect(store.find('e')!.dishes.map((one) => Boolean(one.listedAt))).toEqual([true, false]);
    expect(store.find('e')!.dishes[0].listedTimes).toBe(2.5);
    expect(server.markDishesListed.mock.calls[0][0]).toEqual({ a: 2.5 });
  });

  it('keeps one link, and gives back its token', async () => {
    server.shareEvent.mockResolvedValue({ token: 'abc', includeRecipes: true });
    const store = await open();
    expect(await store.share('e', true)).toBe('abc');
    expect(store.find('e')!.share).toEqual({ token: 'abc', includeRecipes: true });
  });
});

it('never puts a treat for a pet from the Library on the menu (PIN-243)', async () => {
  server.fetchEventCards.mockResolvedValue([]);
  const store = await open();
  expect(await store.fill('e', { ...kitchen, recipes: [mine('t', { treat_for: ['dog', 'cat'] })] })).toEqual({ added: 0, missing: ['main'] });
  expect(await store.fill('e', { ...kitchen, recipes: [mine('t', { treat_for: ['dog'] }), mine('r')] })).toEqual({ added: 1, missing: [] });
  expect(store.find('e')!.dishes.map((one) => one.recipeId)).toEqual(['r']);
});
