import { assertEquals, assertThrows } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import { parseTakes, parseTransformRequest } from './transformRequest.ts';

const RECIPE_ID = '0b9a4b6e-3f7c-4f1e-9a51-2a8d6c1e7f30';

const valid = () => ({
  variant: ' vegan ',
  recipe: {
    id: ` ${RECIPE_ID} `,
    original_url: ' https://example.com/soup ',
    title: '  Tomato soup ',
    servings: 4,
    ingredients: [{ name: ' tomato ', quantity: 3, unit: ' pcs ' }],
    instructions: [{ step: 1, text: ' Chop. ' }],
    calories: 320,
  },
});

/** The exact 400 body a request gets. */
function rejection(body: unknown): [number, string] {
  try {
    parseTransformRequest(body);
  } catch (err) {
    if (err instanceof HttpError) return [err.status, JSON.stringify(err.body)];
    throw err;
  }
  throw new Error('expected a rejection');
}

const error400 = (message: string): [number, string] => [400, JSON.stringify({ error: message })];

Deno.test('a valid request is trimmed and normalised as before', () => {
  assertEquals(parseTransformRequest(valid()), {
    instruction: undefined,
    variant: 'vegan',
    kitchenAutoApply: false,
    translateTo: null,
    takes: null,
    stream: false,
    requestId: null,
    title: 'Tomato soup',
    servings: 4,
    ingredients: [{ name: 'tomato', quantity: 3, unit: 'pcs' }],
    instructions: [{ step: 1, text: 'Chop.' }],
    calories: 320,
    sourceLanguage: null,
    recipeId: RECIPE_ID,
    sourceUrl: 'https://example.com/soup',
  });
});

Deno.test('instruction, kitchen flag, servings and recipe identity', () => {
  const parsed = parseTransformRequest({
    ...valid(),
    variant: 'not-a-variant',
    instruction: `  ${'x'.repeat(500)}`,
    kitchen_auto_apply: true,
    recipe_id: 'not-a-uuid',
    original_url: ' https://example.com/top ',
    recipe: { ...valid().recipe, servings: undefined, id: undefined },
  });
  assertEquals(parsed.instruction, 'x'.repeat(400));
  assertEquals(parsed.variant, undefined);
  assertEquals(parsed.kitchenAutoApply, true);
  assertEquals(parsed.servings, 1);
  assertEquals(parsed.recipeId, null);
  assertEquals(parsed.sourceUrl, 'https://example.com/top');
  assertEquals(parseTransformRequest({ ...valid(), kitchen_auto_apply: 'yes' }).kitchenAutoApply, false);
});

Deno.test('translate_to is an app language, and only with kitchen auto-apply (PIN-218)', () => {
  const parse = (extra: Record<string, unknown>) =>
    parseTransformRequest({ ...valid(), ...extra, recipe: { ...valid().recipe, source_language: ' en ' } });
  assertEquals(parse({ kitchen_auto_apply: true, translate_to: 'he' }).translateTo, 'he');
  assertEquals(parse({ kitchen_auto_apply: true, translate_to: 'he' }).sourceLanguage, 'en');
  assertEquals(parse({ translate_to: 'he' }).translateTo, null);
  assertEquals(parse({ kitchen_auto_apply: true, translate_to: 'de' }).translateTo, null);
  assertEquals(parse({ kitchen_auto_apply: true, translate_to: 7 }).translateTo, null);
});

Deno.test('an ingredient with no unit is accepted and kept (PIN-202: "oil for frying", "salt to taste")', () => {
  const parsed = parseTransformRequest({
    ...valid(),
    recipe: {
      ...valid().recipe,
      ingredients: [
        { name: ' neutral oil for frying (peanut) ', quantity: 0, unit: '' },
        { name: 'salt', quantity: 0, unit: ' ' },
        { name: 'egg', quantity: 2 },
        { name: 'pepper', quantity: 0, unit: null },
        { name: 'tomato', quantity: 3, unit: ' pcs ' },
      ],
    },
  });
  assertEquals(parsed.ingredients, [
    { name: 'neutral oil for frying (peanut)', quantity: 0, unit: '' },
    { name: 'salt', quantity: 0, unit: '' },
    { name: 'egg', quantity: 2, unit: '' },
    { name: 'pepper', quantity: 0, unit: '' },
    { name: 'tomato', quantity: 3, unit: 'pcs' },
  ]);
});

Deno.test('every bad request keeps its old { error } body', () => {
  const missingGoal = error400('Missing "variant" or "instruction" in request body');
  assertEquals(rejection({ ...valid(), variant: undefined }), missingGoal);
  assertEquals(rejection({ ...valid(), variant: 'spicy', instruction: '   ' }), missingGoal);

  const withRecipe = (recipe: Record<string, unknown>) => ({ ...valid(), recipe: { ...valid().recipe, ...recipe } });
  assertEquals(rejection({ variant: 'vegan' }), error400('Missing "recipe.title" in request body'));
  assertEquals(rejection(withRecipe({ title: '   ' })), error400('Missing "recipe.title" in request body'));
  assertEquals(rejection(withRecipe({ ingredients: undefined })), error400('Recipe may include at most 60 ingredients'));
  assertEquals(
    rejection(withRecipe({ ingredients: Array(61).fill({ name: 'a', quantity: 1, unit: 'g' }) })),
    error400('Recipe may include at most 60 ingredients'),
  );
  assertEquals(rejection(withRecipe({ instructions: 'x' })), error400('Recipe may include at most 50 instructions'));
  assertEquals(
    rejection(withRecipe({ instructions: Array(51).fill({ step: 1, text: 'a' }) })),
    error400('Recipe may include at most 50 instructions'),
  );

  const noIngredient = error400('Recipe must include at least one ingredient');
  assertEquals(rejection(withRecipe({ ingredients: [] })), noIngredient);
  // Only nameless ones left: nothing to remix.
  assertEquals(rejection(withRecipe({ ingredients: [{ name: ' ', quantity: 1, unit: 'g' }, null, { quantity: 2 }] })), noIngredient);
});

// The apps send the recipe on screen (scaled, translated or swapped). Production refused real recipes with 400s for
// these, so the remix never ran (PIN-204); they are repaired instead.
const repaired = (recipe: Record<string, unknown>) => parseTransformRequest({ ...valid(), recipe: { ...valid().recipe, ...recipe } });

Deno.test('servings that are not a whole number in range are rounded and held to 1-1000', () => {
  for (const [servings, expected] of [
    [2.5, 3],
    [1.4, 1],
    [0, 1],
    [-3, 1],
    [1001, 1000],
    ['4', 4],
    ['lots', 1],
    [null, 1],
    [undefined, 1],
    [Number.NaN, 1],
  ] as const) {
    assertEquals(repaired({ servings }).servings, expected, String(servings));
  }
});

Deno.test('an ingredient amount that is missing, not a number, negative or huge becomes 0', () => {
  const quantities = [null, undefined, Number.NaN, -1, 1_000_001, Number.POSITIVE_INFINITY, 'a lot'];
  const parsed = repaired({ ingredients: quantities.map((quantity) => ({ name: 'flour', quantity, unit: 'g' })) });
  assertEquals(parsed.ingredients.map((i) => i.quantity), quantities.map(() => 0));
  assertEquals(repaired({ ingredients: [{ name: 'flour', quantity: '1.5', unit: 'cup' }] }).ingredients[0].quantity, 1.5);
  assertEquals(repaired({ ingredients: [{ name: 'flour', quantity: 0.333, unit: 'cup' }] }).ingredients[0].quantity, 0.333);
});

Deno.test('a long name or unit is cut, a unit that is not text is empty, a nameless ingredient is dropped', () => {
  const parsed = repaired({
    ingredients: [
      { name: `  ${'x'.repeat(200)} `, quantity: 1, unit: 'g' },
      { name: 'salt', quantity: 1, unit: ` ${'u'.repeat(60)}` },
      { name: 'egg', quantity: 2, unit: 5 },
      { name: '', quantity: 1, unit: 'g' },
      { name: 42, quantity: 1 },
      null,
      'tomato',
    ],
  });
  assertEquals(parsed.ingredients, [
    { name: 'x'.repeat(160), quantity: 1, unit: 'g' },
    { name: 'salt', quantity: 1, unit: 'u'.repeat(40) },
    { name: 'egg', quantity: 2, unit: '' },
  ]);
});

Deno.test('steps: blank ones dropped, long ones cut, all numbered 1, 2, 3 in the order sent', () => {
  const parsed = repaired({
    instructions: [
      { step: 0, text: ' Chop. ' },
      { text: 'Fry.' },
      { step: 1.5, text: '   ' },
      { step: '7', text: 'x'.repeat(1_200) },
      { step: 3 },
      null,
      { step: 9, text: 'Serve.' },
    ],
  });
  assertEquals(parsed.instructions, [
    { step: 1, text: 'Chop.' },
    { step: 2, text: 'Fry.' },
    { step: 3, text: 'x'.repeat(1_000) },
    { step: 4, text: 'Serve.' },
  ]);
  assertEquals(repaired({ instructions: [] }).instructions, []);
});

Deno.test('a long title is cut, and calories out of range are dropped', () => {
  assertEquals(repaired({ title: 'x'.repeat(250) }).title, 'x'.repeat(200));
  for (const calories of [-1, 10_000_001, 'many', null]) {
    assertEquals(repaired({ calories }).calories, undefined, String(calories));
  }
  assertEquals(repaired({ calories: '300' }).calories, 300);
  assertEquals(repaired({ calories: 812.5 }).calories, 812.5);
});

Deno.test('a body that is not an object, or a non-string goal, throws a TypeError (a 500), as the old code did', () => {
  assertThrows(() => parseTransformRequest(null), TypeError);
  assertThrows(() => parseTransformRequest({ ...valid(), variant: 5 }), TypeError);
  assertThrows(() => parseTransformRequest({ ...valid(), instruction: 5 }), TypeError);
});

Deno.test('takes (PIN-204): left out is null, so older apps get the old answer; otherwise 1 to 3', () => {
  assertEquals(parseTransformRequest(valid()).takes, null);
  assertEquals(parseTransformRequest({ ...valid(), takes: 3 }).takes, 3);
  assertEquals(parseTransformRequest({ ...valid(), takes: 2 }).takes, 2);
  assertEquals(parseTakes(null), null);
  assertEquals(parseTakes(1), 1);
  assertEquals(parseTakes(9), 3);
  assertEquals(parseTakes(0), 1);
  assertEquals(parseTakes(-4), 1);
  assertEquals(parseTakes(2.4), 2);
  assertEquals(parseTakes(' 3 '), 3);
  assertEquals(parseTakes('many'), 1);
  assertEquals(parseTakes(true), 1);
});

Deno.test('request_id: a UUID is kept, anything else is null (PIN-204)', () => {
  assertEquals(parseTransformRequest({ ...valid(), request_id: ` ${RECIPE_ID} ` }).requestId, RECIPE_ID);
  assertEquals(parseTransformRequest({ ...valid(), request_id: 'not-a-uuid' }).requestId, null);
  assertEquals(parseTransformRequest({ ...valid(), request_id: 42 }).requestId, null);
  assertEquals(parseTransformRequest(valid()).requestId, null);
});

Deno.test('stream: only with a request id and more than one take (PIN-206)', () => {
  const base = { ...valid(), request_id: RECIPE_ID, takes: 3 };
  assertEquals(parseTransformRequest({ ...base, stream: true }).stream, true);
  assertEquals(parseTransformRequest(base).stream, false);
  assertEquals(parseTransformRequest({ ...base, stream: 'yes' }).stream, false);
  assertEquals(parseTransformRequest({ ...base, stream: true, request_id: undefined }).stream, false);
  assertEquals(parseTransformRequest({ ...base, stream: true, takes: 1 }).stream, false);
  assertEquals(parseTransformRequest({ ...base, stream: true, takes: undefined }).stream, false);
});
