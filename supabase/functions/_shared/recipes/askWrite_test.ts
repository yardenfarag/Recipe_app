import { assert, assertEquals } from 'jsr:@std/assert@1';

import type { LlmRecipe } from '../extraction/recipeExtraction.ts';
import { askKitchenFrom } from './askKitchen.ts';
import { sanitizeReading } from './askRead.ts';
import type { Source } from './askSearch.ts';
import { copyOverlap, notAskedFor, recipeProblem, withoutWhatItIsNot, writeMessage, writeSystemPrompt } from './askWrite.ts';

const brief = (fields: Record<string, unknown> = {}) => sanitizeReading({ verdict: 'recipe', dish: 'Pad thai', ...fields }).brief;

function recipe(names: string[], steps: string[] = ['Cook it all together.']): LlmRecipe {
  return {
    found_recipe: true,
    title: 'Test',
    source_language: 'en',
    servings: 2,
    ingredients: names.map((name) => ({ name, quantity: 1, unit: '' })),
    instructions: steps.map((text, i) => ({ step: i + 1, text })),
  } as unknown as LlmRecipe;
}

const peanutCook = askKitchenFrom({ allergies: ['peanuts'] });

Deno.test('an allergen the ask did not name is a problem; one it named is not', () => {
  const problem = recipeProblem(recipe(['rice noodles', 'peanuts']), brief(), peanutCook, 'pad thai');
  assert(problem?.includes('peanuts'));
  assertEquals(recipeProblem(recipe(['rice noodles', 'peanuts']), brief(), peanutCook, 'peanut butter noodles'), null);
  assertEquals(recipeProblem(recipe(['rice noodles']), brief(), peanutCook, 'pad thai'), null);
  assertEquals(notAskedFor(peanutCook.avoid, 'peanut noodles').allergies, []);
});

Deno.test('a dog treat with onion or chocolate is a problem, whatever the cook is allergic to', () => {
  const dog = brief({ eater: 'dog' });
  assert(recipeProblem(recipe(['oat flour', 'dark chocolate']), dog, peanutCook, 'dog biscuits')?.includes('chocolate'));
  assert(recipeProblem(recipe(['chicken stock']), dog, peanutCook, 'dog treat')?.includes('stock'));
  assertEquals(recipeProblem(recipe(['oat flour', 'pumpkin', 'peanuts']), dog, peanutCook, 'dog treat'), null);
});

Deno.test("the cook's kitchen reaches the writer only for people's food", () => {
  const kitchen = askKitchenFrom({ allergies: ['milk'], diets: ['vegan'], autoApplyOnExtract: true });
  const base = { ask: 'x', answers: [], language: 'he', sources: [], kitchen };
  const people = writeMessage({ ...base, brief: brief() });
  assert(people.includes('avoid list'));
  assert(people.includes('Make it vegan'));
  assert(people.includes('(no sources found)'));
  const cat = writeMessage({ ...base, brief: brief({ eater: 'cat' }) });
  assertEquals(cat.includes('avoid list'), false);
  assert(writeSystemPrompt(brief({ eater: 'cat' })).includes('No dairy'));
  assert(writeSystemPrompt(brief({ eater: 'baby' })).includes('no honey'));
});

Deno.test('copy overlap counts shared 8-word runs in the steps against the closest source', () => {
  const steps = 'Heat the oil in a wide pan over medium heat and add the onion';
  const source: Source = { url: 'https://a.example', host: 'a.example', israeli: false, title: '', rating: null, recipe: `Title: X\nIngredients:\noil\nSteps:\n${steps}` };
  assertEquals(copyOverlap(recipe(['oil'], [steps]), [source]), 1);
  assertEquals(copyOverlap(recipe(['oil'], ['Warm some oil, then soften the onion slowly until golden.']), [source]), 0);
  assertEquals(copyOverlap(recipe(['oil'], ['Short.']), [source]), 0);
});

Deno.test('what a name says it is not is never a problem, what it is still is', () => {
  assertEquals(withoutWhatItIsNot('vegetable oil, not peanut oil'), 'vegetable oil');
  assertEquals(withoutWhatItIsNot('plain peanut butter made only with peanuts, with no xylitol or birch sugar'), 'plain peanut butter made only with peanuts');
  assertEquals(withoutWhatItIsNot('שמן צמחי, לא שמן בוטנים'), 'שמן צמחי');
  assertEquals(withoutWhatItIsNot('noodles'), 'noodles');
  assertEquals(withoutWhatItIsNot('peanuts (not too many)'), 'peanuts');
  assertEquals(recipeProblem(recipe(['rice noodles', 'vegetable oil, not peanut oil']), brief(), peanutCook, 'pad thai'), null);
  const dog = brief({ eater: 'dog' });
  assertEquals(recipeProblem(recipe(['peanut butter with no xylitol or birch sugar', 'oat flour']), dog, peanutCook, 'dog treats'), null);
  assert(recipeProblem(recipe(['garlic, not too much']), dog, peanutCook, 'dog treats')?.includes('garlic'));
  // ADR 044 allows stock that says it has no onion or garlic, however it says it.
  for (const stock of ['low-sodium chicken stock with no onion or garlic', 'chicken stock (no onion or garlic)', 'onion-free and garlic-free chicken stock']) {
    assertEquals(recipeProblem(recipe([stock, 'rice']), dog, peanutCook, 'dog treats'), null, stock);
  }
  assert(recipeProblem(recipe(['chicken stock']), dog, peanutCook, 'dog treats')?.includes('chicken stock'));
});
