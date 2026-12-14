// npx deno test -A --no-lock --config supabase/functions/deno.json supabase/functions/_shared/recipes/enrich/workOutParts_test.ts

import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import { buildPartsUserText, needsParts, readParts, withParts } from './workOutParts.ts';

const named = (...names: string[]) => names.map((name) => ({ name, quantity: 1, unit: 'tbsp' }));

Deno.test('a recipe needs parts when a plain list names an ingredient twice', () => {
  assertEquals(needsParts(named('olive oil', 'cabbage', 'Olive oil')), true);
  assertEquals(needsParts(named('soy sauce (for chicken)', 'egg', 'soy sauce, divided')), true);
  assertEquals(needsParts(named('שמן זית', 'כרוב', 'שמן זית، לטיגון')), true);
  assertEquals(needsParts(named('olive oil', 'cabbage', 'sesame oil')), false);
  assertEquals(needsParts([{ name: 'salt', part: 'For the dough' }, { name: 'salt', part: 'Sauce' }]), false);
  assertEquals(needsParts(null), false);
  assertEquals(needsParts([{ name: '' }, { name: '' }]), false);
});

Deno.test('the model reads numbered rows without zero amounts', () => {
  const text = buildPartsUserText({
    title: 'Chicken',
    ingredients: [{ name: 'salt', quantity: 0, unit: 'to taste' }, { name: 'oil', quantity: 2, unit: 'tbsp' }],
    instructions: [{ step: 1, text: 'Fry.' }],
  });
  assertStringIncludes(text, '1. to taste salt\n2. 2 tbsp oil\nSteps:\n1. Fry.');
});

Deno.test("each part's rows are put together, in the order of the parts", () => {
  const worked = readParts(
    { parts: [{ heading: 'For the chicken:', rows: [1, 3] }, { heading: 'For the glaze', rows: [2, 4] }] },
    4,
    false,
  );
  assertEquals(worked, {
    order: [0, 2, 1, 3],
    parts: ['For the chicken', 'For the chicken', 'For the glaze', 'For the glaze'],
    translations: {},
  });
  assertEquals(withParts(named('a', 'b', 'c', 'd'), worked!).map((row) => `${row.part}/${row.name}`), [
    'For the chicken/a',
    'For the chicken/c',
    'For the glaze/b',
    'For the glaze/d',
  ]);
});

Deno.test('no row is lost or doubled, whatever the model answers', () => {
  // Row 2 in both parts, row 12 in none, row 99 doesn't exist.
  const rows = [1, 2, 3, 4, 5, 6];
  const worked = readParts({ parts: [{ heading: 'A', rows }, { heading: 'B', rows: [2, 7, 8, 9, 10, 11, 99] }] }, 12, false)!;
  assertEquals([...worked.order].sort((a, b) => a - b), Array.from({ length: 12 }, (_, i) => i));
  assertEquals(worked.parts.filter((part) => part === 'A').length, 6);
  // The row left out goes with the one before it.
  assertEquals(worked.parts[worked.order.indexOf(11)], 'B');
});

Deno.test('an answer without usable parts leaves the list plain', () => {
  assertEquals(readParts({ parts: [] }, 3, false), null);
  assertEquals(readParts({ parts: [{ heading: 'Ingredients', rows: [1, 2, 3] }] }, 3, false), null);
  assertEquals(readParts({ parts: [{ heading: '', rows: [1] }, { heading: 'B', rows: [2, 3] }] }, 3, false), null);
  assertEquals(readParts({ parts: [{ heading: 'A', rows: [1] }, { heading: 'B', rows: [2] }] }, 9, false), null);
  assertEquals(readParts({}, 3, false), null);
  assertEquals(readParts(null, 3, false), null);
});

Deno.test('a language with a heading missing is left out', () => {
  const heading = (en: string, he: string) => ({ heading: en, heading_en: en, heading_he: he, heading_ar: en, heading_ru: en, heading_es: en });
  const worked = readParts(
    { parts: [{ ...heading('Sauce', 'לרוטב'), heading_ru: ' ', rows: [1] }, { ...heading('Dough', 'לבצק'), rows: [2, 3] }] },
    3,
    true,
  )!;
  assertEquals(worked.translations.he, ['לרוטב', 'לבצק', 'לבצק']);
  assertEquals('ru' in worked.translations, false);
});
