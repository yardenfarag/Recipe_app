// npx deno test -A --no-lock supabase/functions/_shared/recipeEstimates_test.ts

import { assertEquals, assertRejects, assertStringIncludes } from 'jsr:@std/assert@1';

import { TAG_LANGUAGE_RULE, TAG_RULES } from '../extraction/recipeExtraction.ts';
import { estimateRecipeFields, estimateRecipeNutrition, systemPromptFor, TAGS_REMINDER, tagsReminder } from './recipeEstimates.ts';

const brownies = {
  title: 'Brown Butter Brownie',
  servings: 1,
  ingredients: [
    { name: 'butter', quantity: 120, unit: 'g' },
    { name: 'carrot', quantity: 10_000, unit: 'g' },
  ],
  instructions: [{ step: 1, text: 'Brown the butter, mix and bake.' }],
  fields: ['calories' as const, 'estimated_time_minutes' as const, 'effort_level' as const],
  amountRows: [],
};

async function withModel(answer: Record<string, unknown> | Response, fn: () => Promise<void>) {
  const original = globalThis.fetch;
  const key = Deno.env.get('OPENROUTER_API_KEY');
  Deno.env.set('OPENROUTER_API_KEY', 'test-key');
  globalThis.fetch = (() =>
    Promise.resolve(
      answer instanceof Response
        ? answer
        : Response.json({
          model: 'openai/gpt-6-luna',
          choices: [{ message: { content: JSON.stringify(answer) }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, cost: 0.00001 },
        }),
    )) as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = original;
    if (key === undefined) Deno.env.delete('OPENROUTER_API_KEY');
    else Deno.env.set('OPENROUTER_API_KEY', key);
  }
}

Deno.test('an estimate in range is kept', async () => {
  await withModel(
    { calories_reasoning: 'r', calories: 5_300, time_reasoning: 't', estimated_time_minutes: 60, effort_level: 'Easy' },
    async () => {
      const { values } = await estimateRecipeFields(brownies);
      assertEquals(values.calories?.calories, 5_300);
      assertEquals(values.estimated_time_minutes?.minutes, 60);
      assertEquals(values.effort_level, 'Easy');
    },
  );
});

// 10 kg of carrots in a brownie: the model answers, but past the 10,000 kcal limit. That is a
// result (unknown), not a failure, so the field is settled and never retried in a loop.
Deno.test('an estimate outside the database range settles as unknown, not as a failure', async () => {
  await withModel(
    { calories_reasoning: 'r', calories: 42_000, time_reasoning: 't', estimated_time_minutes: 0, effort_level: 'Easy' },
    async () => {
      const { values } = await estimateRecipeFields(brownies);
      assertEquals(values.calories, { calories: null, reasoning: 'r', nutrition: null });
      assertEquals(values.estimated_time_minutes, { minutes: null, reasoning: 't' });
    },
  );
});

// The model's "amounts are unspecified" answer: 0 kcal with 0/0/0 macros. Never stored as "0 kcal".
for (const calories of [0, 1]) {
  Deno.test(`${calories} kcal settles as unknown, with no macros`, async () => {
    await withModel(
      { calories_reasoning: 'cannot tell', calories, protein_g: 0, carbs_g: 0, fat_g: 0, effort_level: 'Easy' },
      async () => {
        const { values } = await estimateRecipeFields(brownies);
        assertEquals(values.calories, { calories: null, reasoning: 'cannot tell', nutrition: null });
      },
    );
  });
}

// The post didn't say how many the turkey feeds: the model is told so, and its count comes back in range.
Deno.test('servings asked for: the stored 1 is not shown as the source count, and the answer is fitted', async () => {
  const original = globalThis.fetch;
  const key = Deno.env.get('OPENROUTER_API_KEY');
  Deno.env.set('OPENROUTER_API_KEY', 'test-key');
  const sent: string[] = [];
  const answers = [{ servings: 10, calories_reasoning: 'r', calories: 8_500 }, { servings: 500 }, { servings: 2.5 }];
  globalThis.fetch = ((_url: string, init: RequestInit) => {
    sent.push(String(init.body));
    return Promise.resolve(Response.json({
      model: 'openai/gpt-6-luna',
      choices: [{ message: { content: JSON.stringify(answers[sent.length - 1]) }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, cost: 0.00001 },
    }));
  }) as typeof fetch;
  try {
    const turkey = { ...brownies, title: 'Roast turkey', fields: ['servings' as const, 'calories' as const] };
    const first = await estimateRecipeFields(turkey);
    assertEquals(first.values.servings, 10);
    assertEquals(first.values.calories?.calories, 8_500);
    assertEquals(sent[0].includes('Servings: not stated'), true);
    assertEquals((await estimateRecipeFields({ ...turkey, fields: ['servings'] })).values.servings, 100);
    assertEquals((await estimateRecipeFields({ ...turkey, fields: ['servings'] })).values.servings, undefined);
  } finally {
    globalThis.fetch = original;
    if (key === undefined) Deno.env.delete('OPENROUTER_API_KEY');
    else Deno.env.set('OPENROUTER_API_KEY', key);
  }
});

Deno.test('a requested estimate the model left out settles as unknown', async () => {
  await withModel({ effort_level: 'Medium' }, async () => {
    const { values } = await estimateRecipeFields(brownies);
    assertEquals(values.calories?.calories, null);
    assertEquals(values.estimated_time_minutes?.minutes, null);
  });
});

Deno.test('a failed call settles nothing, so the fields stay pending for a retry', async () => {
  await withModel(new Response('upstream down', { status: 500 }), async () => {
    await assertRejects(() => estimateRecipeFields(brownies));
  });
});

// PIN-80: macros ride on the calorie estimate.
Deno.test('macros that fit the calories come back with them', async () => {
  await withModel(
    { calories_reasoning: 'r', calories: 2_000, protein_g: 30, carbs_g: 220, fat_g: 110, effort_level: 'Easy' },
    async () => {
      const { values } = await estimateRecipeFields(brownies);
      assertEquals(values.calories, { calories: 2_000, reasoning: 'r', nutrition: { protein_g: 30, carbs_g: 220, fat_g: 110 } });
    },
  );
});

Deno.test('macros that do not fit, or are left out, never fail the calorie estimate', async () => {
  await withModel({ calories_reasoning: 'r', calories: 2_000, protein_g: 5, carbs_g: 5, fat_g: 5 }, async () => {
    const { values } = await estimateRecipeFields(brownies);
    assertEquals(values.calories, { calories: 2_000, reasoning: 'r', nutrition: null });
  });
  await withModel({ calories_reasoning: 'r', calories: 2_000 }, async () => {
    const { values } = await estimateRecipeFields(brownies);
    assertEquals(values.calories?.nutrition, null);
  });
});

Deno.test('the macros backfill keeps a split that fits the stored calories', async () => {
  const input = { ...brownies, calories: 2_000 };
  await withModel({ protein_g: 30, carbs_g: 220, fat_g: 110 }, async () => {
    assertEquals((await estimateRecipeNutrition(input)).nutrition, { protein_g: 30, carbs_g: 220, fat_g: 110 });
  });
  await withModel({ protein_g: 300, carbs_g: 220, fat_g: 110 }, async () => {
    assertEquals((await estimateRecipeNutrition(input)).nutrition, null);
  });
});

// Luna wrote English tags on 19 of 21 Russian, Arabic and Spanish recipes, and sometimes the other fields into the tags
// ("calories: 2850"), while its instructions held every field's rules and one English example (30 Dec 2026).
Deno.test('a call for tags alone gets the tag rule, with its language, and no other field\'s rules', () => {
  const prompt = systemPromptFor(new Set(['tags']), false);
  assertStringIncludes(prompt, TAG_RULES);
  assertStringIncludes(prompt, TAG_LANGUAGE_RULE);
  for (const other of ['calories', 'estimated_time_minutes', 'effort_level', 'cost_estimate', 'ingredient_amounts']) {
    assertEquals(prompt.includes(other), false, other);
  }
});

Deno.test('each field asked for brings its own rules', () => {
  const prompt = systemPromptFor(new Set(['calories', 'estimated_time_minutes', 'effort_level', 'cost_estimate', 'ingredient_amounts']), true);
  for (const rule of ['- calories', '- estimated_time_minutes', '- effort_level', '- cost_estimate', '- ingredient_amounts']) {
    assertStringIncludes(prompt, rule);
  }
  assertEquals(prompt.includes('- tags'), false);
  // No rows to convert, no rules for them.
  assertEquals(systemPromptFor(new Set(['ingredient_amounts']), false).includes('- ingredient_amounts'), false);
});

Deno.test('asked for tags, the message names the title\'s language next to the recipe', async () => {
  const sent: string[] = [];
  const original = globalThis.fetch;
  const key = Deno.env.get('OPENROUTER_API_KEY');
  Deno.env.set('OPENROUTER_API_KEY', 'test-key');
  globalThis.fetch = ((_url: unknown, init?: RequestInit) => {
    sent.push(String(init?.body ?? ''));
    return Promise.resolve(Response.json({
      model: 'openai/gpt-6-luna',
      choices: [{ message: { content: JSON.stringify({ tags: ['Суп', ' борщ '], effort_level: 'Easy' }) }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, cost: 0.00001 },
    }));
  }) as typeof fetch;
  try {
    const borscht = { ...brownies, title: 'Борщ с говядиной' };
    const { values } = await estimateRecipeFields({ ...borscht, fields: ['tags'] });
    assertEquals(values.tags, ['суп', 'борщ']);
    assertStringIncludes(sent[0], TAGS_REMINDER);
    await estimateRecipeFields({ ...borscht, fields: ['effort_level'] });
    assertEquals(sent[1].includes('tags:'), false);
    // A caller that knows the language says it outright, in place of the rule to pick by.
    await estimateRecipeFields({ ...borscht, title: 'Griechische Bohnen', fields: ['tags'], tagsLanguage: 'en' });
    assertStringIncludes(sent[2], 'tags: write them in English');
    assertEquals(sent[2].includes(TAGS_REMINDER), false);
    await estimateRecipeFields({ ...borscht, fields: ['tags'], tagsLanguage: 'ru' });
    assertStringIncludes(sent[3], 'tags: write them in Russian');
    await estimateRecipeFields({ ...borscht, fields: ['effort_level'], tagsLanguage: 'ru' });
    assertEquals(sent[4].includes('tags:'), false);
  } finally {
    globalThis.fetch = original;
    if (key === undefined) Deno.env.delete('OPENROUTER_API_KEY');
    else Deno.env.set('OPENROUTER_API_KEY', key);
  }
});

// Yarden, 30 Dec 2026: a Turkish or French recipe keeps English tags. The app isn't in those languages, so its readers,
// the meal plan and the lists on pinch-app.io/recipes know none of their words.
Deno.test('the tag rule keeps English for recipes in languages the app is not in', () => {
  for (const text of [TAG_LANGUAGE_RULE, TAGS_REMINDER]) {
    assertStringIncludes(text, 'English, Hebrew, Spanish, Russian or Arabic');
    assertStringIncludes(text.toLowerCase(), 'any other language');
  }
});

Deno.test('tagsReminder names a known language, and falls back to the rule', () => {
  assertStringIncludes(tagsReminder('en'), 'in English');
  assertStringIncludes(tagsReminder('he'), 'in Hebrew');
  assertStringIncludes(tagsReminder('es'), 'in Spanish');
  assertStringIncludes(tagsReminder('ar'), 'in Arabic');
  for (const unknown of [undefined, null, '', 'tr']) assertEquals(tagsReminder(unknown), TAGS_REMINDER);
});
