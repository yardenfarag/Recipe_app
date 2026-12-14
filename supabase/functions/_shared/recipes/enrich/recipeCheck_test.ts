// npx deno test -A --no-lock supabase/functions/_shared/recipes/enrich/recipeCheck_test.ts

import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import { buildCheckUserText, checkRecipeMakesSense, MAX_NOTES, readNotes, worthChecking } from './recipeCheck.ts';

const note = (over: Record<string, unknown> = {}) => ({
  kind: 'missing_heat',
  row: 0,
  step: 2,
  fine_because: 'A cook would know.',
  sure: true,
  spoils: true,
  message: "The recipe doesn't say how hot the oven should be.",
  he: 'לא כתוב באיזו טמפרטורה לאפות.',
  es: ' ',
  ...over,
});

Deno.test('readNotes keeps the sure ones that would spoil the dish', () => {
  const answer = { notes: [note(), note({ sure: false }), note({ spoils: false }), note({ kind: 'too_boring' }), note({ message: ' ' })] };
  assertEquals(readNotes(answer, 5, 3), [
    { kind: 'missing_heat', row: null, step: 2, message: "The recipe doesn't say how hot the oven should be.", translations: { he: 'לא כתוב באיזו טמפרטורה לאפות.' } },
  ]);
});

Deno.test('readNotes: nothing to say is an answer, a broken one is not', () => {
  assertEquals(readNotes({ notes: [] }, 5, 3), []);
  assertEquals(readNotes({}, 5, 3), null);
  assertEquals(readNotes(null, 5, 3), null);
});

Deno.test('readNotes stops at the most people read', () => {
  assertEquals(readNotes({ notes: Array.from({ length: 6 }, () => note()) }, 5, 3)?.length, MAX_NOTES);
});

Deno.test('readNotes cuts off JSON or HTML left after the message, and drops one that is only that', () => {
  const answer = { notes: [note({ message: 'The steps use butter, but it isn\'t in the ingredients."}]}</br>' }), note({ message: '{"notes":[]}' })] };
  assertEquals(readNotes(answer, 5, 3)?.map((n) => n.message), ["The steps use butter, but it isn't in the ingredients."]);
});

Deno.test('the model is told amounts and headings, and that 1 serving means unknown', () => {
  const recipe = {
    title: 'Pie',
    servings: 1,
    ingredients: [{ name: 'flour', quantity: 0.33333, unit: 'kg', part: 'For the dough' }, { name: 'salt', quantity: 0, unit: '' }],
    instructions: [{ text: 'Mix.' }],
  };
  assertEquals(buildCheckUserText(recipe), 'Title: Pie\nIngredients:\n1. 0.33 kg flour [For the dough]\n2. salt\nSteps:\n1. Mix.');
  assertStringIncludes(buildCheckUserText({ ...recipe, servings: 4 }), 'Servings (may be a guess): 4');
});

Deno.test('a recipe with one ingredient or no steps is left unchecked, with no model call', async () => {
  const one = { title: 'Tea', ingredients: [{ name: 'tea' }], instructions: [{ text: 'Steep.' }] };
  assertEquals(worthChecking(one), false);
  assertEquals(await checkRecipeMakesSense(one), { notes: null, usages: [] });
});
