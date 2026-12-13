// npx deno test -A --no-lock supabase/functions/_shared/recipes/enrich/recipeLabelsOnSave_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import type { HubPublishDecision } from '../recipeCards.ts';
import {
  labelAfterExtract,
  type LabelOnSaveDeps,
  missingLabels,
  sameIngredientNames,
  worthOwnCheck,
} from './recipeLabelsOnSave.ts';

function deps(calls: string[], stored: string[] | null = ['halal']): LabelOnSaveDeps {
  return {
    fillCard: (id) => {
      calls.push(`fill:${id}`);
      return Promise.resolve(['vegan', 'vegetarian']);
    },
    readCard: (id) => {
      calls.push(`read:${id}`);
      return Promise.resolve(stored);
    },
    checkRecipe: () => {
      calls.push('check');
      return Promise.resolve(['kosher']);
    },
  };
}

const published: HubPublishDecision = {
  status: 'published',
  cardId: 'c1',
  canonicalKey: 'k',
  needsDiets: true,
  needsCourses: true,
  replaced: false,
};
const existing: HubPublishDecision = {
  status: 'existing',
  cardId: 'c2',
  canonicalKey: 'k',
  needsDiets: false,
  needsCourses: false,
  filled: [],
};
const skipped: HubPublishDecision = { status: 'skipped', reason: 'opted_out' };

Deno.test('a new Hub card: its own check labels the recipe too, with no extra call', async () => {
  for (const kind of ['diets', 'courses'] as const) {
    const calls: string[] = [];
    assertEquals(await labelAfterExtract(kind, published, 'u1', deps(calls), true), ['vegan', 'vegetarian']);
    assertEquals(calls, ['fill:c1']);
  }
});

Deno.test('a card checked before: its answer is read, no model call', async () => {
  const calls: string[] = [];
  assertEquals(await labelAfterExtract('diets', existing, 'u1', deps(calls), true), ['halal']);
  assertEquals(calls, ['read:c2']);
});

Deno.test('a card with diets but no courses (from before PIN-224): only its courses are checked', async () => {
  const calls: string[] = [];
  const decision = { ...existing, needsCourses: true };
  await labelAfterExtract('diets', decision, 'u1', deps(calls), true);
  await labelAfterExtract('courses', decision, 'u1', deps(calls), true);
  assertEquals(calls, ['read:c2', 'fill:c2']);
});

Deno.test('a card whose answer is "no course fits": that is an answer, no second check', async () => {
  const calls: string[] = [];
  assertEquals(await labelAfterExtract('courses', existing, 'u1', deps(calls, []), true), []);
  assertEquals(calls, ['read:c2']);
});

Deno.test('no card (the cook does not share, a photo): a check of its own', async () => {
  const calls: string[] = [];
  assertEquals(await labelAfterExtract('diets', skipped, 'u1', deps(calls), true), ['kosher']);
  assertEquals(calls, ['check']);
});

Deno.test('a guest with no card: nothing to label, no model call', async () => {
  const calls: string[] = [];
  assertEquals(await labelAfterExtract('diets', skipped, null, deps(calls), true), null);
  assertEquals(calls, []);
});

Deno.test('a card whose ingredients differ: its answer is not used, the recipe gets a check of its own', async () => {
  const calls: string[] = [];
  assertEquals(await labelAfterExtract('diets', existing, 'u1', deps(calls, null), true), ['kosher']);
  assertEquals(calls, ['read:c2', 'check']);
});

Deno.test("a partial or one-line recipe: no check of its own (the editor's save checks it)", async () => {
  const calls: string[] = [];
  assertEquals(await labelAfterExtract('diets', skipped, 'u1', deps(calls), false), null);
  assertEquals(calls, []);
});

Deno.test('worthOwnCheck: full, with two named ingredients', () => {
  const two = { ingredients: [{ name: 'Rice' }, { name: 'egg' }] };
  assertEquals(worthOwnCheck(true, two), true);
  assertEquals(worthOwnCheck(false, two), false);
  assertEquals(worthOwnCheck(true, { ingredients: [{ name: 'rice' }, { name: ' ' }] }), false);
  assertEquals(worthOwnCheck(true, { ingredients: 'rice' }), false);
});

Deno.test('sameIngredientNames: case and spaces aside, the same names in order', () => {
  assertEquals(sameIngredientNames([{ name: 'Rice ' }, { name: 'egg' }], [{ name: 'rice', quantity: 1 }, { name: 'Egg' }]), true);
  assertEquals(sameIngredientNames([{ name: 'rice' }, { name: 'egg' }], [{ name: 'egg' }, { name: 'rice' }]), false);
  assertEquals(sameIngredientNames([{ name: 'rice' }], [{ name: 'rice' }, { name: 'bacon' }]), false);
  assertEquals(sameIngredientNames([], []), false);
});

Deno.test('missingLabels: null or absent is missing, an empty list is an answer', () => {
  assertEquals(missingLabels({}), ['diets', 'courses']);
  assertEquals(missingLabels({ diets: [], courses: null }), ['courses']);
  assertEquals(missingLabels({ diets: ['vegan'], courses: [] }), []);
});
