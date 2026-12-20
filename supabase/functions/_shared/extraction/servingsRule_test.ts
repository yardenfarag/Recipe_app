import { assert, assertStringIncludes } from 'jsr:@std/assert@1';
import { CALORIE_RULES, INSTRUCTION_RULES, RECIPE_SCHEMA } from './recipeExtraction.ts';

Deno.test('the model says what the recipe makes before it writes the servings', () => {
  const keys = Object.keys(RECIPE_SCHEMA.properties);
  assert(keys.indexOf('servings_reasoning') < keys.indexOf('servings'));
  // Required: Luna skips optional fields, and without the reason "makes 24 falafel" came back as 24 servings.
  assert(RECIPE_SCHEMA.required.includes('servings_reasoning'));
});

Deno.test('a number of pieces is not a number of servings, and the count is kept in a step', () => {
  assertStringIncludes(CALORIE_RULES, 'A number of pieces is not a number of servings when a person eats several of them');
  assertStringIncludes(CALORIE_RULES, 'multiply it by the number of pieces (24), not by the people you worked out');
  assertStringIncludes(INSTRUCTION_RULES, 'how many pieces the batch makes');
});
