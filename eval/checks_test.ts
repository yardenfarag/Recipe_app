// npx -y deno test -A --no-lock --unstable-sloppy-imports eval/checks_test.ts

import { assertEquals, assertThrows } from 'jsr:@std/assert@1';

import { CHECK_KINDS } from '../supabase/functions/_shared/recipes/enrich/recipeCheck.ts';
import { applyEdits, type CheckCase, isExpected, sampleOf } from './checks.ts';

const recipe = {
  title: 'Bread',
  ingredients: [{ name: 'flour', quantity: 500, unit: 'g' }, { name: 'salt', quantity: 2, unit: 'tsp' }],
  instructions: [{ text: 'Mix.' }, { text: 'Bake at 220°C.' }],
};
const note = { kind: 'amount' as const, row: 2, step: null, message: 'x', translations: {} };

Deno.test('applyEdits plants the mistake and leaves the recipe itself alone', () => {
  const salty = applyEdits(recipe, [{ row: 2, unit: 'cup' }, { step: 2, from: ' at 220°C', to: '' }]);
  assertEquals((salty.ingredients as { unit: string }[])[1].unit, 'cup');
  assertEquals((salty.instructions as { text: string }[])[1].text, 'Bake.');
  assertEquals(recipe.instructions[1].text, 'Bake at 220°C.');
  assertEquals((applyEdits(recipe, [{ dropRow: 1 }, { dropStep: 2 }]).ingredients as unknown[]).length, 1);
});

Deno.test('applyEdits stops when the Hub recipe no longer says what the case replaces', () => {
  assertThrows(() => applyEdits(recipe, [{ step: 1, from: 'Knead', to: '' }]), Error, 'Knead');
});

Deno.test('isExpected: the row, the step or the kind is enough; a right dish expects nothing', () => {
  assertEquals(isExpected(note, { rows: [2] }), true);
  assertEquals(isExpected(note, { kinds: ['amount'] }), true);
  assertEquals(isExpected(note, { rows: [1], steps: [2], kinds: ['missing_heat'] }), false);
  assertEquals(isExpected(note, undefined), false);
});

Deno.test('sampleOf gives the same recipes for the same seed', () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  assertEquals(sampleOf(items, 5, 3), sampleOf(items, 5, 3));
  assertEquals(new Set(sampleOf(items, 50, 3)).size, 50);
});

Deno.test('the cases: unique, every mistake says what to find, every right dish expects nothing', async () => {
  const { cases }: { cases: CheckCase[] } = JSON.parse(await Deno.readTextFile(new URL('./cases/checks.json', import.meta.url)));
  assertEquals(new Set(cases.map((c) => c.id)).size, cases.length);
  for (const c of cases) {
    assertEquals(Boolean(c.slug) !== Boolean(c.recipe), true, c.id);
    assertEquals(Boolean(c.expect), c.kind !== 'unusual', c.id);
    for (const kind of c.expect?.kinds ?? []) assertEquals(CHECK_KINDS.includes(kind), true, c.id);
  }
});
