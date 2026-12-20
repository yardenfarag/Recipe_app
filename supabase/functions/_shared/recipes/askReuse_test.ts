import { assertEquals } from 'jsr:@std/assert@1';

import type { Db } from '../core/supabaseAdmin.ts';
import { askKitchenFrom, EMPTY_ASK_KITCHEN } from './askKitchen.ts';
import { sanitizeReading } from './askRead.ts';
import { parseAskRequest } from './askRequest.ts';
import { findAskRecipe, keepAskRecipe, reuseKey } from './askReuse.ts';

const brief = (fields: Record<string, unknown> = {}) => sanitizeReading({ verdict: 'recipe', plain: true, dish: 'Shakshuka', ...fields }).brief;
const ask = (text = 'shakshuka', more: Record<string, unknown> = {}) => parseAskRequest({ ask: text, request_id: 'req-123456', language: 'en', ...more });
const key = (fields = {}, request = ask(), kitchen = EMPTY_ASK_KITCHEN) => reuseKey(request, brief(fields), kitchen)?.key ?? null;

Deno.test('the key is the language, the dish, the servings and the time, however the name is written', () => {
  assertEquals(key({ servings: 2 }), 'v1|en|dish|shakshuka|2|');
  assertEquals(key({ dish: 'Banana  Bread' }), key({ dish: 'banana bread' }));
  assertEquals(key({ dish: 'שַׁקְשׁוּקָה' }), key({ dish: 'שקשוקה' }));
  assertEquals(key({ dish: "ג'חנון" }), key({ dish: 'ג׳חנון' }));
  const keys = [key(), key({ servings: 2 }), key({ servings: 4 }), key({ max_minutes: 30 }), key({ kind: 'drink' }), key({}, ask('x', { language: 'he' }))];
  assertEquals(new Set(keys).size, keys.length);
});

Deno.test('a recipe made for one cook has no key', () => {
  assertEquals(key({ plain: false }), null);
  for (const fields of [{ notes: 'for Maya' }, { without: ['onion'] }, { avoid: ['milk'] }, { must_use: ['garlic'] }, { eater: 'baby' }, { eater: 'dog' }]) {
    assertEquals(key(fields), null, JSON.stringify(fields));
  }
  assertEquals(key({ dish: 'Lentil soup', must_use: ['lentil'] }), 'v1|en|dish|lentil soup||');
  // The words say it even when the reading missed it.
  assertEquals(key({}, ask("shakshuka, I'm allergic to milk")), null);
  assertEquals(key({}, ask('shakshuka', { clarification: { answers: [], skipped: true } })), null);
  for (const profile of [{ allergies: ['milk'] }, { otherAllergies: ['kiwi'] }, { diets: ['vegan'] }, { dislikes: ['olives'] }]) {
    assertEquals(key({}, ask(), askKitchenFrom(profile)), null, JSON.stringify(profile));
  }
});

Deno.test('only a dish name can be a key', () => {
  for (const dish of ['', '!!!', 'see www.example.com', 'a/b', 'call 0501234567', 'x'.repeat(61)]) assertEquals(key({ dish }), null, dish);
});

/** A client whose calls answer with `result`, or throw it. */
function db(result: unknown) {
  return { rpc: () => ({ abortSignal: () => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)) }) } as unknown as Db;
}
const KEY = { key: 'k', language: 'en', dish: 'Shakshuka' };

Deno.test('a lookup that fails, or finds something that is no recipe, means the recipe is written', async () => {
  const recipe = { title: 'Shakshuka', ingredients: [], instructions: [] };
  assertEquals(await findAskRecipe(db({ data: [{ id: 'r1', recipe }], error: null }), 'u', KEY, false), { id: 'r1', recipe });
  for (const result of [{ data: [], error: null }, { data: [{ id: 'r1', recipe: {} }], error: null }, { data: null, error: { message: 'down' } }, new Error('timeout')]) {
    assertEquals(await findAskRecipe(db(result), 'u', KEY, false), null);
  }
  await keepAskRecipe(db(new Error('down')), 'u', KEY, recipe);
});
