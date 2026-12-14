import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import { completion, withModel } from '../testing/applianceModelStub.ts';
import { localizeCulinaryUnit } from './culinaryUnits.ts';
import {
  nameWithoutUnit,
  recipeAlreadyInLanguage,
  resolveTranslatedUnit,
  translateRecipeWithLlm,
  translateTimeouts,
  translateTimeoutsAfterAnswer,
} from './translateRecipe.ts';
import { glossaryFor } from './translationGlossary.ts';

Deno.test('resolveTranslatedUnit keeps the model’s empty unit instead of the source unit (PIN-53)', () => {
  assertEquals(resolveTranslatedUnit('קישוא', '', 'en', 1), '');
  assertEquals(resolveTranslatedUnit('green cabbage', '', 'he', 1), '');
  assertEquals(resolveTranslatedUnit('saucisses', '', 'en', 6), '');
  assertEquals(resolveTranslatedUnit('adet', '', 'he', 2), '');
  assertEquals(resolveTranslatedUnit('bunch', '', 'he', 1), 'צרור');
  assertEquals(resolveTranslatedUnit('beau bouquet', 'bunch', 'en', 1), 'bunch');
  assertEquals(resolveTranslatedUnit('shot', 'מנה', 'he', 1), 'מנה');
  assertEquals(resolveTranslatedUnit('cups', 'כוסות', 'he', 0.5), 'כוס');
});

Deno.test('a Russian pack is a package, and a stick in Russian is палочка, not пачка (PIN-77)', () => {
  assertEquals(resolveTranslatedUnit('пачки', 'stick', 'en', 0.333), 'package');
  assertEquals(resolveTranslatedUnit('пачка', '', 'he', 1), 'אריזה');
  assertEquals(resolveTranslatedUnit('stick', 'пачка', 'ru', 1), 'палочка');
  assertEquals(resolveTranslatedUnit('sticks', '', 'ru', 2), 'палочки');
});

Deno.test('nameWithoutUnit drops a leading copy of the unit, and nothing else (PIN-77)', () => {
  assertEquals(nameWithoutUnit('שיני שום כתושות', 'שיני'), 'שום כתושות');
  assertEquals(nameWithoutUnit('שן שום', 'שן'), 'שום');
  assertEquals(nameWithoutUnit('Aceitunas negras', 'aceitunas'), 'negras');
  assertEquals(nameWithoutUnit('שום', 'שיני'), 'שום');
  assertEquals(nameWithoutUnit('שיני', 'שיני'), 'שיני');
  assertEquals(nameWithoutUnit('cupcake liners', 'cup'), 'cupcake liners');
  assertEquals(nameWithoutUnit('שמנת מתוקה', ''), 'שמנת מתוקה');
});

Deno.test('a translated garlic clove reads "2 שיני שום", not "2 שיני שיני שום" (PIN-77)', async () => {
  await withModel(
    [
      completion({
        title: 'שום',
        ingredients: [{ i: 0, name: 'שיני שום כתושות', unit: 'שיני' }],
        instructions: [{ i: 0, text: 'כותשים את השום.' }],
      }),
    ],
    async () => {
      const result = await translateRecipeWithLlm({
        targetLanguage: 'he',
        title: 'Garlic',
        ingredients: [{ name: 'garlic, minced', quantity: 2, unit: 'cloves' }],
        instructions: [{ step: 1, text: 'Mince the garlic.' }],
      });
      assertEquals(result.ingredients.map((i) => `${i.quantity} ${i.unit} ${i.name}`), ['2 שיני שום כתושות']);
    },
  );
});

Deno.test('the server unit table follows the same plural rules as the app', () => {
  assertEquals(localizeCulinaryUnit('tsp', 'he', 0.5), 'כפית');
  assertEquals(localizeCulinaryUnit('cup', 'ru', 5), 'стаканов');
  assertEquals(localizeCulinaryUnit('יחידות', 'en', 2), '');
  assertEquals(localizeCulinaryUnit('to taste', 'he', 0), 'לפי הטעם');
});

Deno.test('recipeAlreadyInLanguage spots a recipe already in the target language', () => {
  const english = {
    title: 'Keto Brownies',
    ingredients: [{ name: 'almond flour', quantity: 120, unit: 'g' }],
    instructions: [
      { step: 1, text: 'Preheat the oven to 170°C and line the pan.' },
      { step: 2, text: 'Melt the chocolate and butter, then add the eggs and mix until smooth.' },
    ],
  };
  assert(recipeAlreadyInLanguage(english, 'en'));
  assert(!recipeAlreadyInLanguage(english, 'he'));
  assert(!recipeAlreadyInLanguage(english, 'es'));

  const hebrew = {
    title: 'עוגת שוקולד',
    ingredients: [{ name: 'קמח', quantity: 2, unit: 'כוסות' }],
    instructions: [{ step: 1, text: 'מערבבים את כל החומרים ואופים 30 דקות ב-180 מעלות.' }],
  };
  assert(recipeAlreadyInLanguage(hebrew, 'he'));
  assert(!recipeAlreadyInLanguage(hebrew, 'en'));

  const spanish = {
    title: 'Tarta de queso',
    ingredients: [{ name: 'queso crema', quantity: 300, unit: 'g' }],
    instructions: [{ step: 1, text: 'Mezcla el queso con los huevos y la nata, y hornea hasta que cuaje, unos 40 minutos.' }],
  };
  assert(recipeAlreadyInLanguage(spanish, 'es'));
  assert(!recipeAlreadyInLanguage(spanish, 'en'));
});

Deno.test('glossaryFor gives only the terms in the recipe, in the target language', () => {
  const lines = glossaryFor('1 cup heavy cream, 2 tbsp cornstarch, salt', 'he');
  assertEquals(lines, ['"heavy cream" → שמנת מתוקה', '"cornstarch" → קורנפלור']);
  assertEquals(glossaryFor('צנצנת סילאן', 'en'), ['"סילאן" → silan (date syrup)']);
  assertEquals(glossaryFor('lemon juice', 'es'), ['"lemon juice" → zumo de limón']);
  assertEquals(glossaryFor('heavy cream', 'en'), []);
});

Deno.test('translateRecipeWithLlm sends the style notes and glossary, and never puts the source unit back', async () => {
  await withModel(
    [
      completion({
        title: 'כרוב צלוי',
        ingredients: [
          { i: 0, name: 'כרוב ירוק', unit: '' },
          { i: 1, name: 'שמנת מתוקה', unit: 'כוסות' },
        ],
        instructions: [{ i: 0, text: 'מחממים את התנור ל-350°F.' }],
      }),
    ],
    async ({ calls }) => {
      const result = await translateRecipeWithLlm({
        targetLanguage: 'he',
        title: 'Roasted Cabbage',
        ingredients: [
          { name: 'green cabbage', quantity: 1, unit: 'green cabbage' },
          { name: 'heavy cream', quantity: 0.5, unit: 'cup' },
        ],
        instructions: [{ step: 1, text: 'Preheat the oven to 350°F.' }],
      });
      assertEquals(result.ingredients.map((i) => i.unit), ['', 'כוס']);
      const messages = calls[0].messages as { role: string; content: string }[];
      const user = messages.find((m) => m.role === 'user')!.content;
      assertStringIncludes(user, 'impersonal present plural');
      assertStringIncludes(user, '"heavy cream" → שמנת מתוקה');
      const system = messages.find((m) => m.role === 'system')!.content;
      assertStringIncludes(system, '350°F stays 350°F');
    },
  );
});

Deno.test('a stalled background translation leaves its fallback time to translate (10 Dec 2026)', () => {
  const background = translateTimeouts('translate_background');
  assert(background.attemptTimeoutMs !== undefined);
  // Four languages side by side end by 24 s at p99, so a healthy single call is rarely cut off...
  assert(background.attemptTimeoutMs >= 20_000);
  // ...and the fallback gets at least 20 s, not the 16 s that failed a Russian recipe.
  assert(background.timeoutMs - background.attemptTimeoutMs >= 20_000);
  // Still within the 45 s that fits after extract-recipe's answer, inside the 150 s worker.
  assert(background.timeoutMs <= 45_000);
  // A cook waiting keeps one limit for the whole call.
  assertEquals(translateTimeouts('translate').attemptTimeoutMs, undefined);
});

Deno.test('PIN-231: a long recipe gets the time its import left over, inside the 150 s an Edge Function has', () => {
  // A quick import: both models get time for 30 ingredients and 15 steps (terra took up to 31 s, its fallback 40 s).
  assertEquals(translateTimeoutsAfterAnswer(0, 30_000), { timeoutMs: 100_000, attemptTimeoutMs: 50_000 });
  // A slower one: what is left.
  assertEquals(translateTimeoutsAfterAnswer(0, 80_000), { timeoutMs: 65_000, attemptTimeoutMs: 32_500 });
  // One that used nearly all of it: the 45 s it always had.
  assertEquals(translateTimeoutsAfterAnswer(0, 138_000), { timeoutMs: 45_000, attemptTimeoutMs: 22_500 });
});

Deno.test('the app expects the same translation version the function writes', async () => {
  const { TRANSLATION_VERSION } = await import('./translateRecipe.ts');
  const { CURRENT_TRANSLATION_VERSION } = await import('../../../../shared/lib/translationVersion.ts');
  assertEquals(CURRENT_TRANSLATION_VERSION, TRANSLATION_VERSION);
});

const garlicBread = {
  targetLanguage: 'ru' as const,
  title: 'Garlic bread',
  ingredients: [
    { name: 'garlic, minced', quantity: 2, unit: 'cloves' },
    { name: 'butter', quantity: 50, unit: 'g', metric: { quantity: 50, unit: 'g' } },
  ],
  instructions: [{ step: 3, text: 'Mix and spread.', timestamp_seconds: 12 }],
};

Deno.test('PIN-205: the answer has no amounts or step numbers; they come from the source', async () => {
  await withModel(
    [
      completion({
        title: 'Чесночный хлеб',
        ingredients: [{ i: 0, name: 'чеснока', unit: 'зубчика' }, { i: 1, name: 'сливочного масла', unit: 'г' }],
        instructions: [{ i: 0, text: 'Смешайте и намажьте.' }],
      }),
    ],
    async ({ calls }) => {
      const result = await translateRecipeWithLlm(garlicBread);
      assertEquals(result.ingredients.map((i) => i.quantity), [2, 50]);
      assertEquals(result.ingredients[1].metric, { quantity: 50, unit: 'g' });
      assertEquals(result.instructions, [{ step: 3, text: 'Смешайте и намажьте.', timestamp_seconds: 12 }] as never);
      const format = JSON.stringify(calls[0].response_format);
      assert(!format.includes('quantity') && !format.includes('"step"') && !format.includes('source_index'));
    },
  );
});

Deno.test('PIN-205: usual names from the ingredient bank go beside their ingredient', async () => {
  await withModel(
    [
      completion({
        title: 'Чесночный хлеб',
        ingredients: [{ i: 0, name: 'чеснока', unit: 'зубчика' }, { i: 1, name: 'сливочного масла', unit: 'г' }],
        instructions: [{ i: 0, text: 'Смешайте и намажьте.' }],
      }),
    ],
    async ({ calls }) => {
      await translateRecipeWithLlm(garlicBread, { usualNames: new Map([[1, 'сливочного масла']]) });
      const messages = calls[0].messages as { role: string; content: string }[];
      const user = messages.find((m) => m.role === 'user')!.content;
      assertStringIncludes(user, '- i=0 | quantity=2 | unit=cloves | name=garlic, minced\n');
      assertStringIncludes(user, '- i=1 | quantity=50 | unit=g | name=butter | usual=сливочного масла\n');
    },
  );
});

const twoParts = {
  targetLanguage: 'he' as const,
  title: 'Cabbage and chicken',
  ingredients: [
    { part: 'For the cabbage', name: 'olive oil', quantity: 2, unit: 'tbsp' },
    { part: 'For the chicken', name: 'olive oil', quantity: 1, unit: 'tbsp' },
  ],
  instructions: [{ step: 1, text: 'Roast the cabbage.' }],
};
const twoPartsAnswer = (parts: unknown) =>
  completion({
    title: 'כרוב ועוף',
    ingredients: [{ i: 0, name: 'שמן זית', unit: 'כפות' }, { i: 1, name: 'שמן זית', unit: 'כף' }],
    instructions: [{ i: 0, text: 'צולים את הכרוב.' }],
    parts,
  });

Deno.test('headings are translated once each and put back on their ingredients', async () => {
  await withModel([twoPartsAnswer(['לכרוב', 'לעוף'])], async ({ calls }) => {
    const result = await translateRecipeWithLlm(twoParts);
    assertEquals(result.ingredients.map((i) => i.part), ['לכרוב', 'לעוף']);
    const messages = calls[0].messages as { role: string; content: string }[];
    assertStringIncludes(messages.find((m) => m.role === 'user')!.content, '1. For the cabbage\n2. For the chicken');
  });
});

Deno.test('a heading the model left out or gave twice stays in the source language', async () => {
  for (const answer of [undefined, ['למנה', 'למנה']]) {
    await withModel([twoPartsAnswer(answer)], async () => {
      const result = await translateRecipeWithLlm(twoParts);
      assertEquals(result.ingredients.map((i) => i.part), ['For the cabbage', 'For the chicken']);
    });
  }
});

Deno.test('a plain list is translated without asking for headings', async () => {
  await withModel(
    [
      completion({
        title: 'Чесночный хлеб',
        ingredients: [{ i: 0, name: 'чеснока', unit: 'зубчика' }, { i: 1, name: 'сливочного масла', unit: 'г' }],
        instructions: [{ i: 0, text: 'Смешайте и намажьте.' }],
      }),
    ],
    async ({ calls }) => {
      const result = await translateRecipeWithLlm(garlicBread);
      assert(result.ingredients.every((i) => !('part' in i)));
      assert(!JSON.stringify(calls[0]).includes('"parts"'));
    },
  );
});
