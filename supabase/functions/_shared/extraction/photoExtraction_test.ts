// npx -y deno@2 test -A --no-lock --config supabase/functions/deno.json supabase/functions/_shared/extraction/photoExtraction_test.ts
//
// Import a recipe from a photo: how long the photo model may take.

import { assert, assertEquals } from 'jsr:@std/assert@1';

import type { GenerateLlmJsonOptions } from '../llm/llmClient.ts';
import { extractRecipeFromImage, IMAGE_TIMEOUT_MS } from './recipeExtraction.ts';

/** Stands in for generateLlmJson and keeps the options of each call. */
function model() {
  const calls: GenerateLlmJsonOptions[] = [];
  const generate = <T>(options: GenerateLlmJsonOptions) => {
    calls.push(options);
    return Promise.resolve({
      data: {
        found_recipe: true,
        title: 'Shakshuka',
        ingredients: [{ name: 'eggs', quantity: 4, unit: '' }],
        instructions: [{ step: 1, text: 'Crack in the eggs.' }],
        dish_photo: 'none',
      } as T,
      usage: { model: 'anthropic/claude-sonnet-5.5', kind: 'photo' } as never,
      model: 'anthropic/claude-sonnet-5.5',
      durationMs: 1,
    });
  };
  return { calls, generate };
}

Deno.test('a photo gets the full photo timeout with no deadline', async () => {
  const { calls, generate } = model();
  const result = await extractRecipeFromImage({ imageBase64: 'aGk=' }, generate);
  assertEquals(calls.length, 1);
  assertEquals(calls[0].kind, 'photo');
  assertEquals(calls[0].timeoutMs, IMAGE_TIMEOUT_MS);
  assertEquals(result.recipe.title, 'Shakshuka');
  assertEquals(result.dishPhoto.dish_photo, 'none');
});

Deno.test('the photo timeout is long enough for a slow Sonnet answer (7 Dec 2026: cut off at 45 s)', () => {
  assert(IMAGE_TIMEOUT_MS >= 75_000, `IMAGE_TIMEOUT_MS ${IMAGE_TIMEOUT_MS}`);
});

Deno.test("the request's deadline shortens the photo timeout", async () => {
  const { calls, generate } = model();
  await extractRecipeFromImage({ imageBase64: 'aGk=', deadlineAt: Date.now() + 30_000 }, generate);
  const timeout = calls[0].timeoutMs;
  assert(timeout > 28_000 && timeout <= 30_000, `timeout ${timeout}`);
});

Deno.test('a deadline further away than the cap keeps the cap', async () => {
  const { calls, generate } = model();
  await extractRecipeFromImage({ imageBase64: 'aGk=', deadlineAt: Date.now() + 200_000 }, generate);
  assertEquals(calls[0].timeoutMs, IMAGE_TIMEOUT_MS);
});
