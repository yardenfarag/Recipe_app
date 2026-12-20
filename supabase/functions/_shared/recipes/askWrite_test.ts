import { assert, assertEquals } from 'jsr:@std/assert@1';

import type { LlmRecipe } from '../extraction/recipeExtraction.ts';
import { askKitchenFrom } from './askKitchen.ts';
import { sanitizeReading } from './askRead.ts';
import type { Source } from './askSearch.ts';
import { copyOverlap, fittingSources, isWholeRecipe, writeMessage, writeSystemPrompt } from './askWrite.ts';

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

Deno.test("the cook's kitchen reaches the writer, for a baby only the avoid list and for a pet nothing", () => {
  const kitchen = askKitchenFrom({ allergies: ['milk'], diets: ['vegan'], autoApplyOnExtract: true });
  const base = { ask: 'x', answers: [], skipped: false, language: 'he', sources: [], kitchen };
  const people = writeMessage({ ...base, brief: brief() });
  assert(people.includes('avoid list'));
  assert(people.includes('Make it vegan'));
  assert(people.includes('(no sources found)'));
  const cat = writeMessage({ ...base, brief: brief({ eater: 'cat' }) });
  assertEquals(cat.includes('avoid list'), false);
  const baby = writeMessage({ ...base, brief: brief({ eater: 'baby' }) });
  assert(baby.includes('avoid list'));
  assertEquals(baby.includes('Make it vegan'), false);
  assert(writeSystemPrompt(brief({ eater: 'cat' })).includes('No dairy'));
});

Deno.test('a baby is under 1 unless the ask gives an older age', () => {
  for (const months of [undefined, 0, 8]) {
    assert(writeSystemPrompt(brief({ eater: 'baby', baby_age_months: months })).includes('under 1: no honey'), String(months));
  }
  assertEquals(writeSystemPrompt(brief({ eater: 'baby', baby_age_months: 18 })).includes('no honey'), false);
});

Deno.test('what the ask leaves out reaches the writer, from the reading or from the words themselves', () => {
  const base = { ask: 'pad thai', answers: [], skipped: false, language: 'en', sources: [], kitchen: askKitchenFrom({}) };
  assert(writeMessage({ ...base, brief: brief({ avoid: ['tree_nuts'] }) }).includes('leaves these out, maybe because of an allergy: tree nuts.'));
  assert(writeMessage({ ...base, ask: "pad thai, I'm allergic to peanuts", brief: brief() }).includes('allergy: peanuts.'));
  const answered = [{ question: 'Anything to avoid?', answer: 'allergic to sesame', other: true }];
  assert(writeMessage({ ...base, answers: answered, brief: brief() }).includes('allergy: sesame.'));
  assertEquals(writeMessage({ ...base, brief: brief() }).includes('leaves these out'), false);
});

Deno.test('an allergen the cook asks for is written as asked; the rest of the avoid list holds', () => {
  const base = { answers: [], skipped: false, language: 'en', sources: [], kitchen: askKitchenFrom({ allergies: ['peanuts', 'sesame'] }) };
  const asked = writeMessage({ ...base, ask: 'peanut butter cookies', brief: brief() });
  assert(asked.includes('asks for a food with peanuts: use it as asked'));
  assert(/avoid list: [^.]*sesame/.test(asked));
  assertEquals(/avoid list: [^.]*peanut/.test(asked), false);
  const allergic = writeMessage({ ...base, ask: "pad thai, I'm allergic to peanuts", brief: brief({ avoid: ['peanuts'] }) });
  assertEquals(allergic.includes('use it as asked'), false);
  assert(/avoid list: [^.]*peanut/.test(allergic));
});

Deno.test('only the sources the writer says fit are kept, and all of them when it says nothing usable', () => {
  const sources = ['a', 'b', 'c', 'd'].map((host) => ({ host }) as unknown as Source);
  const hosts = (raw: unknown) => fittingSources(raw, sources).map((s) => s.host).join('');
  assertEquals(hosts([1, 3]), 'ac');
  assertEquals(hosts([]), '');
  for (const raw of [undefined, 'x', [0], [4], ['1']]) assertEquals(hosts(raw), 'abc', JSON.stringify(raw));
});

Deno.test('a recipe written without a fitting source is still a recipe', () => {
  assertEquals(isWholeRecipe({ ...recipe(['rice']), found_recipe: false }), true);
  assertEquals(isWholeRecipe(recipe([])), false);
});

Deno.test('copy overlap counts shared 8-word runs in the steps against the closest source', () => {
  const steps = 'Heat the oil in a wide pan over medium heat and add the onion';
  const source: Source = { url: 'https://a.example', host: 'a.example', israeli: false, title: '', rating: null, recipe: `Title: X\nIngredients:\noil\nSteps:\n${steps}` };
  assertEquals(copyOverlap(recipe(['oil'], [steps]), [source]), 1);
  assertEquals(copyOverlap(recipe(['oil'], ['Warm some oil, then soften the onion slowly until golden.']), [source]), 0);
  assertEquals(copyOverlap(recipe(['oil'], ['Short.']), [source]), 0);
});

Deno.test('the writer is never told to use a food and to leave it out', () => {
  const base = { ask: 'peanut butter cookies', answers: [], language: 'en', sources: [], kitchen: askKitchenFrom({ allergies: ['peanuts'] }) };
  const read = brief({ must_use: ['peanut butter', 'oats'] });
  const skipped = writeMessage({ ...base, skipped: true, brief: read });
  assert(skipped.includes('Use: ["oats"]'));
  assert(skipped.includes('avoid list'));
  assertEquals(skipped.includes('use it as asked'), false);
  const kept = writeMessage({ ...base, skipped: false, answers: [{ question: 'Without peanuts?', answer: 'With peanuts', other: false }], brief: read });
  assert(kept.includes('Use: ["peanut butter","oats"]'));
  assert(kept.includes('use it as asked'));
});
