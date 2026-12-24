import { assertEquals, assertRejects } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { sharedMenu } from './eventShare.ts';
import { parseEventShareRequest } from './eventShareRequest.ts';

/** A client that answers by table, and remembers which columns were asked for. */
function fakeDb(tables: Record<string, unknown>, failing: string[] = []) {
  const asked: Record<string, string[]> = {};
  const db = {
    from(table: string) {
      const builder: unknown = new Proxy({}, {
        get(_target, prop) {
          if (prop === 'then') {
            const answer = failing.includes(table) ? { data: null, error: { message: 'down' } } : { data: tables[table] ?? null, error: null };
            return (resolve: (value: unknown) => void) => resolve(answer);
          }
          return (...args: unknown[]) => {
            (asked[table] ??= []).push(`${String(prop)}:${args.map(String).join('|')}`);
            return builder;
          };
        },
      });
      return builder;
    },
  };
  return { db: db as unknown as Db, asked };
}

const dish = (patch: Record<string, unknown>) => ({ course: 'main', position: 0, title: 'Dish', recipe_id: null, card_id: null, ...patch });
const share = (include_recipes: boolean, event_dishes: unknown[]) => ({
  include_recipes,
  events: { user_id: 'host', name: 'Friday dinner', event_date: '2026-12-18', event_dishes },
});
const recipe = { id: 'r1', title: 'Roast chicken', image_url: 'https://x.test/a.webp', ingredients: [{ name: 'chicken', quantity: 1, unit: '' }], instructions: [{ step: 1, text: 'Roast it.' }], servings: 4 };

Deno.test('a menu without recipes: the dishes in order, with their photos and nothing else', async () => {
  const { db, asked } = fakeDb({
    event_shares: share(false, [dish({ course: 'dessert', title: 'Cake' }), dish({ title: 'Roast chicken', recipe_id: 'r1' }), dish({ course: 'starter', title: 'Soup', card_id: 'c1' })]),
    recipes: [{ id: 'r1', image_url: recipe.image_url }],
    recipe_cards: [],
  });
  assertEquals(await sharedMenu(db, 'token'), {
    name: 'Friday dinner',
    date: '2026-12-18',
    include_recipes: false,
    dishes: [
      { course: 'starter', title: 'Soup' },
      { course: 'main', title: 'Roast chicken', image_url: recipe.image_url },
      { course: 'dessert', title: 'Cake' },
    ],
  });
  // The guests' needs are never even read, and no recipe text either.
  const columns = asked.event_shares.find((call) => call.startsWith('select'))!;
  for (const secret of ['needs', 'people', '*']) assertEquals(columns.includes(secret), false, secret);
  assertEquals(asked.recipes[0], 'select:id, image_url');
});

Deno.test('with the recipes: each in the language the host saw its title in', async () => {
  const { db, asked } = fakeDb({
    event_shares: share(true, [dish({ title: 'עוף בתנור', recipe_id: 'r1' }), dish({ position: 1, title: 'Salad', card_id: 'c1' })]),
    recipes: [recipe],
    recipe_translations: [
      { recipe_id: 'r1', language_code: 'es', title: 'Pollo asado', ingredients: [], instructions: [] },
      { recipe_id: 'r1', language_code: 'he', title: 'עוף בתנור', ingredients: [{ name: 'עוף', quantity: 1, unit: '' }], instructions: [{ step: 1, text: 'לצלות.' }] },
    ],
    recipe_cards: [{ ...recipe, id: 'c1', title: 'Salad' }],
    recipe_card_translations: [],
  });
  const { dishes } = await sharedMenu(db, 'token');
  assertEquals(dishes[0].recipe?.title, 'עוף בתנור');
  assertEquals(dishes[0].recipe?.source_language, 'he');
  assertEquals(dishes[0].recipe?.ingredients, [{ name: 'עוף', quantity: 1, unit: '' }]);
  assertEquals(dishes[1].recipe?.title, 'Salad');
  // Only the host's own recipes, and no card that was taken out of the Hub.
  assertEquals(asked.recipes.includes('eq:user_id|host'), true);
  assertEquals(asked.recipe_cards.includes('is:hidden_at|null'), true);
});

Deno.test('a dish whose recipe is gone keeps its name', async () => {
  const { db } = fakeDb({ event_shares: share(true, [dish({ title: 'Old favourite' })]) });
  assertEquals((await sharedMenu(db, 'token')).dishes, [{ course: 'main', title: 'Old favourite' }]);
});

Deno.test('a link that is off is not found, and a database error is not "not found"', async () => {
  const gone = await assertRejects(() => sharedMenu(fakeDb({}).db, 'token'), HttpError);
  assertEquals(gone.status, 404);
  const original = console.error;
  console.error = () => {};
  const down = await assertRejects(() => sharedMenu(fakeDb({}, ['event_shares']).db, 'token'), HttpError).finally(() => (console.error = original));
  assertEquals(down.status, 500);
});

Deno.test('the request: a token and nothing else', () => {
  assertEquals(parseEventShareRequest({ token: ' abcdefghijklmnopqrstuvwx ', x: 1 }), { token: 'abcdefghijklmnopqrstuvwx' });
  for (const [body, status] of [[null, 400], ['x', 400], [[], 400], [{}, 404], [{ token: 'short' }, 404], [{ token: "x' or 1=1 --aaaaaaaa" }, 404]] as const) {
    try {
      parseEventShareRequest(body);
      throw new Error('expected a failure');
    } catch (error) {
      assertEquals((error as HttpError).status, status);
    }
  }
});

Deno.test('a translated recipe shows Pinch\'s guesses, which only the original row has', async () => {
  const guess = { metric: { quantity: 180, unit: 'ml' }, spoons: { quantity: 0.75, unit: 'cup' } };
  const { db } = fakeDb({
    event_shares: share(true, [dish({ title: 'שוקו', recipe_id: 'r1' })]),
    recipes: [{ ...recipe, title: 'Hot chocolate', ingredients: [{ name: 'milk', quantity: 0, unit: '', guess }] }],
    recipe_translations: [{ recipe_id: 'r1', language_code: 'he', title: 'שוקו', ingredients: [{ name: 'חלב', quantity: 0, unit: '' }], instructions: recipe.instructions }],
  });
  const menu = await sharedMenu(db, 'token');
  assertEquals(menu.dishes[0].recipe?.ingredients, [{ name: 'חלב', quantity: 0, unit: '', guess }]);
});
