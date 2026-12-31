// npx deno test -A --no-lock --config supabase/functions/deno.json supabase/functions/_shared/recipes/enrich/missingEstimates_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import type { EstimateInput } from '../recipeEstimates.ts';
import {
  estimateMissing,
  estimatePatch,
  missingEstimates,
  patchedFields,
  servingsLookUnstated,
  tagLanguage,
  withoutOtherLanguageTags,
  withoutPlaceholderCalories,
} from './missingEstimates.ts';

Deno.test('missingEstimates lists the empty fields, leaving locked ones out', () => {
  assertEquals(missingEstimates({ calories: 500, estimated_time_minutes: null, cost_estimate: '', effort_level: 'Easy', tags: ['soup'] }), [
    'estimated_time_minutes',
    'cost_estimate',
  ]);
  assertEquals(missingEstimates({}, ['calories']), ['estimated_time_minutes', 'cost_estimate', 'effort_level', 'tags']);
});

Deno.test('no tags, or only blank ones, is missing, unless the cook locked them', () => {
  const filled = { servings: 4, calories: 500, estimated_time_minutes: 10, cost_estimate: '$', effort_level: 'Easy' };
  assertEquals(missingEstimates({ ...filled, tags: [] }), ['tags']);
  assertEquals(missingEstimates({ ...filled, tags: [' ', '#'] }), ['tags']);
  assertEquals(missingEstimates({ ...filled, tags: [] }, ['tags']), []);
  assertEquals(missingEstimates({ ...filled, tags: ['dinner'] }), []);
  assertEquals(estimatePatch({ tags: ['dinner'] }), { tags: ['dinner'] });
  assertEquals(patchedFields({ tags: ['dinner'] }), ['tags']);
  assertEquals(estimatePatch({ tags: [] }), {});
});

Deno.test('a pet treat and an Ask recipe keep having no tags, and still get what else they lack', () => {
  const filled = { servings: 4, calories: 500, estimated_time_minutes: 10, cost_estimate: '$', effort_level: 'Easy', tags: [] };
  assertEquals(missingEstimates({ ...filled, treat_for: ['dog'] }), []);
  assertEquals(missingEstimates({ ...filled, inspired_by: [] }), []);
  assertEquals(missingEstimates({ ...filled, treat_for: [], inspired_by: null }), ['tags']);
  assertEquals(missingEstimates({ ...filled, treat_for: ['cat'], calories: null }), ['calories']);
});

Deno.test("0 or 1 kcal, or 0 minutes, is the model's 'can't tell': missing, unless the cook locked it", () => {
  const zero = { servings: 4, calories: 0, estimated_time_minutes: 0, cost_estimate: '$', effort_level: 'Easy', tags: ['soup'] };
  assertEquals(missingEstimates(zero), ['calories', 'estimated_time_minutes']);
  assertEquals(missingEstimates(zero, ['calories', 'estimated_time_minutes']), []);
  assertEquals(missingEstimates({ ...zero, calories: 1, estimated_time_minutes: 10 }), ['calories']);
  assertEquals(missingEstimates({ ...zero, calories: 20, estimated_time_minutes: 10 }), []);
});

// A roast turkey saved as 1 serving of 8,500 kcal: the post didn't say how many it feeds (Dec 2026).
Deno.test('1 serving for a big dish, or with no calories yet, asks for servings too', () => {
  const filled = { estimated_time_minutes: 90, cost_estimate: '$$', effort_level: 'Medium', tags: ['dinner'] };
  assertEquals(missingEstimates({ ...filled, servings: 1, calories: 8_500 }), ['servings']);
  assertEquals(missingEstimates({ ...filled, servings: 1, calories: 1_500 }), ['servings']);
  assertEquals(missingEstimates({ ...filled, servings: 1, calories: null }), ['calories', 'servings']);
  assertEquals(missingEstimates({ ...filled, servings: 1, calories: 0 }), ['calories', 'servings']);
  // A real single portion, a stated yield, or calories the cook set by hand: left alone.
  assertEquals(missingEstimates({ ...filled, servings: 1, calories: 900 }), []);
  assertEquals(missingEstimates({ ...filled, servings: 6, calories: 8_500 }), []);
  assertEquals(missingEstimates({ ...filled, servings: 1, calories: 8_500 }, ['calories']), []);
  assertEquals(servingsLookUnstated({ servings: 0, calories: 2_000 }, false), true);
});

Deno.test('withoutPlaceholderCalories drops 0 or 1 kcal and their 0/0/0 macros, and leaves a real count alone', () => {
  const recipe: { title: string; calories?: number; protein_g?: number; carbs_g?: number; fat_g?: number } = {
    title: 'Hot chocolate',
    calories: 0,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
  };
  assertEquals(withoutPlaceholderCalories(recipe), {
    title: 'Hot chocolate',
    calories: undefined,
    protein_g: undefined,
    carbs_g: undefined,
    fat_g: undefined,
  });
  const real = { title: 'Soup', calories: 900, protein_g: 30 };
  assertEquals(withoutPlaceholderCalories(real), real);
  assertEquals(withoutPlaceholderCalories({ ...recipe, calories: 1 }).calories, undefined);
  const none = { title: 'Soup' };
  assertEquals(withoutPlaceholderCalories(none), none);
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

Deno.test('estimated servings go in the patch only when more than 1', () => {
  assertEquals(estimatePatch({ servings: 10 }), { servings: 10 });
  assertEquals(patchedFields(estimatePatch({ servings: 10 })), ['servings']);
  assertEquals(estimatePatch({ servings: 1 }), {});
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

// Yarden, 30 Dec 2026: tags stay English on recipes in languages the app isn't in. The import models write Turkish
// tags on a Turkish recipe whatever the prompt says, so those are dropped and the filler writes English ones.
Deno.test('withoutOtherLanguageTags drops the tags of a recipe in a language the app is not in', () => {
  const recipe = (title: string, step: string, source_language: string) => ({
    title,
    source_language,
    ingredients: [{ name: 'x', quantity: 1, unit: '' }],
    instructions: [{ step: 1, text: step }],
    tags: ['one', 'two'],
  });
  const turkish = recipe('Fırında sütlaç', 'Pirinci haşlayın, sütü ekleyin ve 10 dakika karıştırın.', 'tr');
  assertEquals(withoutOtherLanguageTags(turkish).tags, []);
  assertEquals(missingEstimates({ ...withoutOtherLanguageTags(turkish), calories: 1_200, estimated_time_minutes: 40, cost_estimate: '$', effort_level: 'Easy', servings: 4 }), ['tags']);
  assertEquals(withoutOtherLanguageTags(recipe('김치볶음밥', '팬에 김치를 볶습니다.', 'ko')).tags, []);

  // The app's five keep theirs, also under a wrong label: the language is read from the text.
  for (const kept of [
    recipe('Lemon chicken', 'Roast for 45 minutes.', 'en'),
    recipe('עוגת שוקולד', 'אופים 40 דקות.', 'he'),
    recipe('עוגת שוקולד', 'אופים 40 דקות.', 'tr'),
    recipe('Сырники', 'Обжаривайте по 3 минуты.', 'ru'),
    recipe('شوربة عدس', 'نطبخها 25 دقيقة.', 'ar'),
    recipe('Lentejas', 'Cuece 40 minutos a fuego lento.', 'es'),
  ]) {
    assertEquals(withoutOtherLanguageTags(kept), kept);
  }
  // Nothing to drop.
  const none = { ...turkish, tags: [] };
  assertEquals(withoutOtherLanguageTags(none), none);
});

// 31 Dec 2026: asked to pick the language itself, the filler left 6 of 31 saved recipes in German, Dutch, Ukrainian
// and Chinese with tags in those languages. The language is now worked out here and said to it outright.
Deno.test('tagLanguage names the language of the tags: the recipe\'s own in the app\'s languages, English in any other', () => {
  const recipe = (title: string, step: string, source_language: string | null) => ({
    title,
    source_language,
    ingredients: [{ name: 'x', quantity: 1, unit: '' }],
    instructions: [{ step: 1, text: step }],
  });
  assertEquals(tagLanguage(recipe('עוגת שוקולד', 'אופים 40 דקות.', 'he')), 'he');
  assertEquals(tagLanguage(recipe('Сырники', 'Обжаривайте по 3 минуты.', 'ru')), 'ru');
  assertEquals(tagLanguage(recipe('شوربة عدس', 'نطبخها 25 دقيقة.', 'ar')), 'ar');
  assertEquals(tagLanguage(recipe('Lentejas', 'Cuece 40 minutos a fuego lento.', 'es')), 'es');
  // Read from the text: a wrong or missing label doesn't hide Hebrew letters.
  assertEquals(tagLanguage(recipe('עוגת שוקולד', 'אופים 40 דקות.', null)), 'he');

  assertEquals(tagLanguage(recipe('Griechische Bohnen', 'Im Ofen 40 Minuten backen.', 'de')), 'en');
  assertEquals(tagLanguage(recipe('Gnocchi uit de airfryer', 'Bak 12 minuten.', 'nl')), 'en');
  assertEquals(tagLanguage(recipe('番茄炒蛋', '大火翻炒两分钟。', 'zh-CN')), 'en');
  assertEquals(tagLanguage(recipe('김치볶음밥', '팬에 김치를 볶습니다.', 'ko')), 'en');

  // Ukrainian is written in Russian's letters, Persian in Arabic's: the label tells them apart.
  const ukrainian = recipe('Рол з тунцем', 'Змастіть тортилью сиром і загорніть.', 'uk');
  assertEquals(tagLanguage(ukrainian), 'en');
  assertEquals(withoutOtherLanguageTags({ ...ukrainian, tags: ['закуска', 'тунець'] }).tags, []);
  assertEquals(tagLanguage(recipe('قورمه سبزی', 'دو ساعت بپزید.', 'fa')), 'en');
  // The label alone isn't enough: Hebrew text under "uk" stays Hebrew.
  assertEquals(tagLanguage(recipe('עוגת שוקולד', 'אופים 40 דקות.', 'uk')), 'he');

  // Reads as English, which an unlabelled Spanish or Italian recipe does too: the filler goes by the tag rule.
  assertEquals(tagLanguage(recipe('Lemon chicken', 'Roast for 45 minutes.', 'en')), null);
  assertEquals(tagLanguage(recipe('Lentejas', 'Cuece 40 minutos.', null)), null);
});

Deno.test('estimateMissing tells the filler the language of the tags, and only when it asks for tags', async () => {
  const seen: EstimateInput[] = [];
  const estimate = (input: EstimateInput) => {
    seen.push(input);
    return Promise.resolve({ values: {}, usage: null });
  };
  const german = {
    title: 'Griechische Bohnen',
    servings: 4,
    ingredients: [{ name: 'weiße Bohnen', quantity: 500, unit: 'g' }],
    instructions: [{ step: 1, text: 'Im Ofen 40 Minuten backen.' }],
    source_language: 'de',
  };
  await estimateMissing(german, ['tags'], estimate);
  await estimateMissing({ ...german, title: 'Сырники', source_language: 'ru' }, ['tags', 'calories'], estimate);
  await estimateMissing({ ...german, title: 'White beans', instructions: [{ step: 1, text: 'Bake.' }], source_language: 'en' }, ['tags'], estimate);
  await estimateMissing(german, ['calories'], estimate);
  assertEquals(seen.map((input) => input.tagsLanguage), ['en', 'ru', null, null]);
});

Deno.test('English tags that come back in other letters are asked for once more, then left out', async () => {
  const ukrainian = {
    title: 'Рол з тунцем',
    servings: 2,
    ingredients: [{ name: 'тунець', quantity: 1, unit: '' }],
    instructions: [{ step: 1, text: 'Загорніть у рол.' }],
    source_language: 'uk',
  };
  const usage = { model: 'm', kind: 'recipe_estimates', promptTokenCount: 100, candidatesTokenCount: 10, thoughtsTokenCount: 0, totalTokenCount: 110, costUsd: 0.001 };
  const answering = (...answers: (string[] | Error)[]) => {
    const asked: EstimateInput[] = [];
    const estimate = (input: EstimateInput) => {
      asked.push(input);
      const answer = answers[asked.length - 1];
      return answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve({ values: { tags: answer, ...(input.fields.includes('cost_estimate') ? { cost_estimate: '$' as const } : {}) }, usage });
    };
    return { asked, estimate };
  };

  // Second answer in English: kept, with what the first call settled, and both calls counted.
  const retried = answering(['закуска', 'тунець'], ['snack', 'tuna wrap']);
  const second = await estimateMissing(ukrainian, ['tags', 'cost_estimate'], retried.estimate, 20_000);
  assertEquals(second.patch, { tags: ['snack', 'tuna wrap'], cost_estimate: '$' });
  assertEquals(retried.asked.map((input) => input.fields), [['tags', 'cost_estimate'], ['tags']]);
  assertEquals(second.usage?.totalTokenCount, 220);
  assertEquals(second.usage?.costUsd, 0.002);

  // Twice in other letters, or a failed second call: no tags, the rest kept.
  for (const last of [['закуска'], new Error('timeout')]) {
    const twice = answering(['закуска', 'тунець'], last);
    assertEquals((await estimateMissing(ukrainian, ['tags', 'cost_estimate'], twice.estimate, 20_000)).patch, { cost_estimate: '$' });
    assertEquals(twice.asked.length, 2);
  }

  // English at once (accents are Latin letters too): one call.
  const once = answering(['snack', 'crème fraîche', 'no-bake']);
  assertEquals((await estimateMissing(ukrainian, ['tags'], once.estimate, 20_000)).patch, { tags: ['snack', 'crème fraîche', 'no-bake'] });
  assertEquals(once.asked.length, 1);

  // No time left for a second answer: left out without asking.
  const late = answering(['закуска']);
  assertEquals((await estimateMissing(ukrainian, ['tags'], late.estimate, 1_000)).patch, {});
  assertEquals(late.asked.length, 1);

  // A Russian recipe keeps its Russian tags: the check is only for tags asked for in English.
  const russian = answering(['закуска', 'тунец']);
  const kept = await estimateMissing({ ...ukrainian, title: 'Ролл с тунцом', instructions: [{ step: 1, text: 'Заверните в ролл.' }], source_language: 'ru' }, ['tags'], russian.estimate, 20_000);
  assertEquals(kept.patch, { tags: ['закуска', 'тунец'] });
  assertEquals(russian.asked.length, 1);
});
