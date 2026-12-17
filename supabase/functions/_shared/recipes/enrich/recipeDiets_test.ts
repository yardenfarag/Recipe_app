// npx deno test -A --no-lock supabase/functions/_shared/recipeDiets_test.ts

import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import {
  buildDietsUserText,
  deriveRecipeDiets,
  DIETS_SCHEMA,
  DIETS_SYSTEM_PROMPT,
  HUB_CONTAINS_KEYS,
  HUB_DIET_KEYS,
  sanitizeContains,
  sanitizeDiets,
  withMeat,
  withoutContradictions,
} from './recipeDiets.ts';
import { completion, failure, STEAK, withModel } from '../../testing/applianceModelStub.ts';

Deno.test('sanitizeDiets keeps known keys in a fixed order and drops the rest', () => {
  assertEquals(sanitizeDiets({ diets: ['high_protein', 'healthier', 'Gluten_Free', 'carnivore', 7] }), [
    'gluten_free',
    'high_protein',
  ]);
});

Deno.test('sanitizeDiets adds the diets a diet implies', () => {
  assertEquals(sanitizeDiets({ diets: ['vegan'] }), ['vegan', 'vegetarian', 'pescatarian', 'dairy_free']);
  assertEquals(sanitizeDiets({ diets: ['keto'] }), ['low_carb', 'keto']);
  assertEquals(sanitizeDiets({ diets: ['paleo'] }), ['gluten_free', 'dairy_free', 'paleo']);
});

Deno.test('sanitizeDiets reads the per-diet true/false answer', () => {
  assertEquals(
    sanitizeDiets({ vegan: false, vegetarian: true, keto: false, paleo: 'yes', gluten_free: true }),
    ['vegetarian', 'pescatarian', 'gluten_free'],
  );
  assertEquals(sanitizeDiets(Object.fromEntries(HUB_DIET_KEYS.map((k) => [k, false]))), []);
  assertEquals(sanitizeDiets({ unrelated: true }), null);
});

Deno.test('the schema is one flat object with a boolean for every diet and every food', () => {
  // Not meat: the diets answer it.
  const keys = [...HUB_DIET_KEYS, ...HUB_CONTAINS_KEYS.filter((k) => k !== 'meat').map((k) => `contains_${k}`)];
  assertEquals(DIETS_SCHEMA.required, keys);
  assertEquals(Object.keys(DIETS_SCHEMA.properties), keys);
});

Deno.test('halal and kosher are Hub diets, with the rules a recipe can show (PIN-180)', () => {
  assertEquals(HUB_DIET_KEYS.includes('halal'), true);
  assertEquals(HUB_DIET_KEYS.includes('kosher'), true);
  assertStringIncludes(DIETS_SYSTEM_PROMPT, '- halal:');
  assertStringIncludes(DIETS_SYSTEM_PROMPT, '- kosher:');
  // The ticket's examples, so a prompt edit can't drop them unnoticed.
  assertStringIncludes(DIETS_SYSTEM_PROMPT, 'a cheeseburger IS halal');
  assertStringIncludes(DIETS_SYSTEM_PROMPT, 'a cheeseburger is NOT kosher');
  assertStringIncludes(DIETS_SYSTEM_PROMPT, 'a beef stew with red wine IS kosher');
});

Deno.test('sanitizeDiets: halal and kosher imply nothing and are implied by nothing', () => {
  assertEquals(sanitizeDiets({ diets: ['vegan'] })?.includes('halal'), false);
  assertEquals(sanitizeDiets({ diets: ['halal', 'kosher'] }), ['halal', 'kosher']);
});

Deno.test('withoutContradictions: pork, shellfish, or meat with dairy is never kosher', () => {
  assertEquals(withoutContradictions(['dairy_free', 'halal', 'kosher'], ['pork', 'soy']), ['dairy_free']);
  assertEquals(withoutContradictions(['pescatarian', 'halal', 'kosher'], ['shellfish']), ['pescatarian', 'halal']);
  assertEquals(withoutContradictions(['halal', 'kosher'], ['milk', 'garlic']), ['halal']);
});

Deno.test('withoutContradictions reads lard, gelatin, marshmallows and ghee from the ingredient names', () => {
  const check = (name: string, diets: ('pescatarian' | 'halal' | 'kosher')[]) =>
    withoutContradictions(diets, [], { ingredients: [{ name }] });
  for (const name of ['oil/lard for frying', 'miniature marshmallows', 'gelatin', 'מרשמלו']) {
    assertEquals(check(name, ['pescatarian', 'halal', 'kosher']), ['pescatarian'], name);
  }
  for (const name of ['vegan marshmallows', 'kosher gelatin', 'collards', 'mallard']) {
    assertEquals(check(name, ['halal', 'kosher']), ['halal', 'kosher'], name);
  }
  assertEquals(check('ghee', ['halal', 'kosher']), ['halal']);
  assertEquals(check('ghee', ['pescatarian', 'kosher']), ['pescatarian', 'kosher']);
});

Deno.test('withoutContradictions takes halal off a dish with a drink with alcohol in it, and keeps kosher', () => {
  const check = (name: string) =>
    withoutContradictions(['pescatarian', 'halal', 'kosher'], [], { ingredients: [{ name }] });
  for (const name of ['dry white wine', 'Beer', 'mirin', 'dark rum', 'vino blanco', 'יין לבן', 'красное вино', 'نبيذ أبيض']) {
    assertEquals(check(name), ['pescatarian', 'kosher'], name);
  }
  for (
    const name of [
      'red wine vinegar',
      'vinagre de vino tinto',
      'חומץ יין',
      'винный уксус',
      'rum extract',
      'ginger beer',
      'שמרי בירה',
      'levadura de cerveza',
      'non-alcoholic beer',
      'ginger',
      'crumbs',
      'swine-free sausage',
    ]
  ) {
    assertEquals(check(name), ['pescatarian', 'halal', 'kosher'], name);
  }
});

Deno.test('withoutContradictions keeps kosher for fish or vegetables with dairy, and for meat without it', () => {
  assertEquals(withoutContradictions(['pescatarian', 'kosher'], ['milk', 'fish']), ['pescatarian', 'kosher']);
  assertEquals(withoutContradictions(['vegetarian', 'pescatarian', 'kosher'], ['milk', 'eggs']), [
    'vegetarian',
    'pescatarian',
    'kosher',
  ]);
  assertEquals(withoutContradictions(['dairy_free', 'halal', 'kosher'], ['onion']), ['dairy_free', 'halal', 'kosher']);
});

Deno.test('withMeat: not pescatarian, or meat by name, is meat', () => {
  assertEquals(withMeat(['milk', 'garlic'], ['halal']), ['milk', 'meat', 'garlic']);
  assertEquals(withMeat(['garlic'], ['vegetarian', 'pescatarian']), ['garlic']);
  const recipe = (name: string) => ({ ingredients: [{ name }] });
  // Labelled pescatarian in December 2026.
  assertEquals(withMeat([], ['pescatarian'], recipe('flank steak')), ['meat']);
  assertEquals(withMeat(['fish'], ['pescatarian'], recipe('tuna steak')), ['fish']);
});

Deno.test('sanitizeContains reads the flat answer the schema asks for', () => {
  assertEquals(sanitizeContains({ vegan: true, contains_pork: true, contains_milk: true, contains_onion: false }), ['milk', 'pork']);
});

Deno.test('sanitizeContains reads the per-food answer or a list, in a fixed order', () => {
  assertEquals(sanitizeContains({ contains: { pork: true, milk: true, onion: false, soy: 'yes' } }), ['milk', 'pork']);
  assertEquals(sanitizeContains({ contains: ['Onion', 'gluten', 'caviar'] }), ['gluten', 'onion']);
  assertEquals(sanitizeContains({ contains: Object.fromEntries(HUB_CONTAINS_KEYS.map((k) => [k, false])) }), []);
  assertEquals(sanitizeContains({ contains: { unrelated: true } }), null);
  assertEquals(sanitizeContains({ diets: {} }), null);
});

Deno.test('sanitizeDiets: an empty list is an answer, a non-list is not', () => {
  assertEquals(sanitizeDiets({ diets: [] }), []);
  assertEquals(sanitizeDiets({ diets: 'vegan' }), null);
  assertEquals(sanitizeDiets(null), null);
});

Deno.test('healthier is never a Hub diet', () => {
  assertEquals((HUB_DIET_KEYS as readonly string[]).includes('healthier'), false);
});

Deno.test('buildDietsUserText lists amounts and names, and steps', () => {
  const text = buildDietsUserText(STEAK);
  assertStringIncludes(text, 'Title: Pan-seared steak');
  assertStringIncludes(text, '- 2 tbsp butter');
  assertStringIncludes(text, '- 1 ribeye steak');
  assertStringIncludes(text, '2. Sear in a hot pan');
});

function answer(diets: string[], contains: string[]) {
  return {
    diets: Object.fromEntries(HUB_DIET_KEYS.map((k) => [k, diets.includes(k)])),
    contains: Object.fromEntries(HUB_CONTAINS_KEYS.map((k) => [k, contains.includes(k)])),
  };
}

/** The flat answer the schema asks for. */
function flatAnswer(diets: string[], contains: string[]) {
  return {
    ...Object.fromEntries(HUB_DIET_KEYS.map((k) => [k, diets.includes(k)])),
    ...Object.fromEntries(HUB_CONTAINS_KEYS.map((k) => [`contains_${k}`, contains.includes(k)])),
  };
}

Deno.test('deriveRecipeDiets returns the sanitized lists and one usage', async () => {
  await withModel([completion(answer(['gluten_free', 'keto', 'kosher'], ['milk']))], async (stub) => {
    const result = await deriveRecipeDiets(STEAK);
    // The model said kosher, but this is steak in butter.
    assertEquals(result.diets, ['gluten_free', 'low_carb', 'keto']);
    assertEquals(result.contains, ['milk', 'meat']);
    assertEquals(result.usages.length, 1);
    assertEquals(result.error, undefined);
    assertEquals(stub.calls.length, 1);
  });
});

Deno.test('deriveRecipeDiets reads the flat answer', async () => {
  await withModel([completion(flatAnswer(['halal'], ['milk', 'onion']))], async () => {
    const result = await deriveRecipeDiets(STEAK);
    assertEquals(result.diets, ['halal']);
    assertEquals(result.contains, ['milk', 'meat', 'onion']);
  });
});

Deno.test('deriveRecipeDiets sets neither list when the answer has only one', async () => {
  // The answer that broke the first backfill batch: the diets, but no foods.
  await withModel([completion(Object.fromEntries(HUB_DIET_KEYS.map((k) => [k, k === 'vegan'])))], async () => {
    const result = await deriveRecipeDiets(STEAK);
    assertEquals(result.diets, null);
    assertEquals(result.contains, null);
    assertEquals(result.error, 'diets_not_a_list');
  });
});

Deno.test('deriveRecipeDiets leaves the card unchecked when the model fails', async () => {
  await withModel([failure(500), failure(500), failure(500)], async () => {
    const result = await deriveRecipeDiets(STEAK, { timeoutMs: 2_000 });
    assertEquals(result.diets, null);
    assertEquals(typeof result.error, 'string');
  });
});

Deno.test('deriveRecipeDiets skips the call when there are no ingredients', async () => {
  await withModel([], async (stub) => {
    const result = await deriveRecipeDiets({ title: 'Empty', ingredients: [], instructions: [] });
    assertEquals(result, { diets: null, contains: null, usages: [] });
    assertEquals(stub.calls.length, 0);
  });
});
