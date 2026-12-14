import { assertEquals } from 'jsr:@std/assert@1';

import type { LlmRecipe } from '../extraction/recipeExtraction.ts';
import { inventedRecipe } from './inventedRecipe.ts';

const LLM: LlmRecipe = {
  found_recipe: true,
  source_language: 'he-IL',
  title: 'Shakshuka',
  servings: 0,
  ingredients: [],
  instructions: [{ step: 1, text: 'Simmer the tomatoes, then crack in the eggs.' }],
  calories_reasoning: '  eggs and oil  ',
  time_reasoning: '   ',
  tags: ['Breakfast'],
};

const OPTS = {
  language: 'en',
  originalUrl: null,
  platform: 'photo' as const,
  imageUrl: 'https://cdn.example/photo.jpg',
  sourceVideoUrl: null,
  aiLabel: null,
  status: 'partial' as const,
  missingFields: ['ingredients'],
  appliances: null,
};

Deno.test('an invented recipe: source and status as given, servings at least 1, reasoning trimmed or null', () => {
  const recipe = inventedRecipe(LLM, OPTS);
  assertEquals(recipe.title, 'Shakshuka');
  assertEquals(recipe.source_language, 'he');
  assertEquals(recipe.servings, 1);
  assertEquals(recipe.extraction_source, 'invented');
  assertEquals(recipe.extraction_status, 'partial');
  assertEquals(recipe.platform, 'photo');
  assertEquals(recipe.image_url, 'https://cdn.example/photo.jpg');
  assertEquals(recipe.original_url, null);
  assertEquals(recipe.calories_reasoning, 'eggs and oil');
  assertEquals(recipe.time_reasoning, null);
  assertEquals(recipe.missing_fields, ['ingredients']);
  assertEquals(recipe.appliances, null);
});

Deno.test('a language the model got wrong falls back to English', () => {
  assertEquals(inventedRecipe({ ...LLM, source_language: 'Hebrew' }, OPTS).source_language, 'en');
  assertEquals(inventedRecipe({ ...LLM, source_language: '' }, { ...OPTS, language: 'fr' }).source_language, 'en');
});
