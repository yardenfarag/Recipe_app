// npx deno test -A --no-lock --config supabase/functions/deno.json supabase/functions/_shared/recipes/enrich/missingEstimates_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import type { EstimateInput } from '../recipeEstimates.ts';
import { estimateMissing, estimatePatch, missingEstimates, patchedFields } from './missingEstimates.ts';

Deno.test('missingEstimates lists the empty fields, leaving locked ones out', () => {
  assertEquals(missingEstimates({ calories: 0, estimated_time_minutes: null, cost_estimate: '', effort_level: 'Easy' }), [
    'estimated_time_minutes',
    'cost_estimate',
  ]);
  assertEquals(missingEstimates({}, ['calories']), ['estimated_time_minutes', 'cost_estimate', 'effort_level']);
});

Deno.test('a patch carries only settled values, with their reasoning and macros', () => {
  const patch = estimatePatch({
    calories: { calories: 900, reasoning: 'pasta and oil', nutrition: { protein_g: 30, carbs_g: 120, fat_g: 30 } },
    estimated_time_minutes: { minutes: null, reasoning: 'unclear' },
    effort_level: 'Medium',
  });
  assertEquals(patch, {
    calories: 900,
    calories_reasoning: 'pasta and oil',
    nutrition: { protein_g: 30, carbs_g: 120, fat_g: 30 },
    effort_level: 'Medium',
  });
  assertEquals(patchedFields(patch), ['calories', 'effort_level']);
});

Deno.test('estimateMissing asks for the given fields over the recipe as written', async () => {
  let seen: EstimateInput | null = null;
  const { patch } = await estimateMissing(
    { title: 'Soup', servings: 0, ingredients: [{ name: 'leek', quantity: 2, unit: '' }], instructions: 'bad' },
    ['cost_estimate'],
    (input) => {
      seen = input;
      return Promise.resolve({ values: { cost_estimate: '$' }, usage: null });
    },
    9_000,
  );
  assertEquals(patch, { cost_estimate: '$' });
  assertEquals(seen!.fields, ['cost_estimate']);
  assertEquals(seen!.servings, 1);
  assertEquals(seen!.instructions, []);
  assertEquals(seen!.timeoutMs, 9_000);
});

Deno.test('nothing missing, no call', async () => {
  const result = await estimateMissing({ title: 'x', servings: 1, ingredients: [], instructions: [] }, [], () => {
    throw new Error('should not be called');
  });
  assertEquals(result, { patch: {}, usage: null });
});
