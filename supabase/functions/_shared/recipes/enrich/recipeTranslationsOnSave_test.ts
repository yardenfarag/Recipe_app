import { assertEquals } from 'jsr:@std/assert@1';

import type { HubPublishDecision } from '../recipeCards.ts';
import type { TranslateRecipeInput } from '../translateRecipe.ts';
import type { AppLanguage, TranslationContent } from '../translationTargets.ts';
import { type CardTranslationsState, translationsAfterExtract, type TranslationsOnSaveDeps } from './recipeTranslationsOnSave.ts';

const recipe = {
  title: 'Lentil soup',
  source_language: 'en',
  ingredients: [{ name: 'red lentils', quantity: 1, unit: 'cup' }, { name: 'onion', quantity: 1, unit: '' }],
  instructions: [{ step: 1, text: 'Chop the onion and fry it until soft.' }, { step: 2, text: 'Add the lentils and simmer.' }],
};

/** A cook on an app build that doesn't send its language: every app language, as before PIN-205. */
const anyLanguage = { userId: 'u1', appLanguage: null };
const hebrewApp = { userId: 'u1', appLanguage: 'he' } as const;

const content = (title: string): TranslationContent => ({ title, ingredients: [], instructions: [] });

const published: HubPublishDecision = { status: 'published', cardId: 'c1', canonicalKey: 'k', needsDiets: true, needsCourses: true, replaced: false };
const existing: HubPublishDecision = { status: 'existing', cardId: 'c1', canonicalKey: 'k', needsDiets: false, needsCourses: false, filled: [] };
const skipped: HubPublishDecision = { status: 'skipped', reason: 'opted_out' };

function fake(card: CardTranslationsState | null, failOn: AppLanguage[] = []) {
  const calls: string[] = [];
  const cardSaves: string[] = [];
  const remembered: Partial<Record<AppLanguage, TranslationContent>>[] = [];
  const deps: TranslationsOnSaveDeps = {
    readCard: (id) => {
      calls.push(`read:${id}`);
      return Promise.resolve(card);
    },
    translate: (input: TranslateRecipeInput) => {
      calls.push(`translate:${input.title}:${input.targetLanguage}`);
      if (failOn.includes(input.targetLanguage as AppLanguage)) return Promise.reject(new Error('timeout'));
      return Promise.resolve({ ...content(`${input.title} (${input.targetLanguage})`), usage: { model: 'm' } as never });
    },
    saveCard: (id, language, value) => {
      cardSaves.push(`${id}/${language}:${value.title}`);
      return Promise.resolve();
    },
    remember: (translations) => {
      remembered.push(translations);
      return Promise.resolve(0);
    },
  };
  return { deps, calls, cardSaves, remembered };
}

const sameCard = (translations: CardTranslationsState['translations'] = {}): CardTranslationsState => ({
  id: 'c1',
  text: { ...recipe, title: 'Lentil Soup ' },
  translations,
});

Deno.test('a new card with the same text: four calls serve the card and the cook', async () => {
  const { deps, calls, cardSaves, remembered } = fake(sameCard());
  const outcome = await translationsAfterExtract(published, recipe, anyLanguage, deps);
  assertEquals(calls.filter((c) => c.startsWith('translate')).length, 4);
  assertEquals(calls.includes('translate:Lentil Soup:en'), false);
  assertEquals(cardSaves.sort(), ['c1/ar:Lentil Soup (ar)', 'c1/es:Lentil Soup (es)', 'c1/he:Lentil Soup (he)', 'c1/ru:Lentil Soup (ru)']);
  assertEquals(Object.keys(remembered[0]).sort(), ['ar', 'es', 'he', 'ru']);
  assertEquals(outcome.sharedWithCard, true);
  assertEquals(outcome.calls, 4);
  assertEquals(outcome.cookLanguages, ['ar', 'es', 'he', 'ru']);
});

Deno.test('a card translated before: no model call, the cook takes its translations', async () => {
  const { deps, calls, cardSaves, remembered } = fake(
    sameCard({ he: content('מרק'), ar: content('شوربة'), ru: content('Суп'), es: content('Sopa') }),
  );
  const outcome = await translationsAfterExtract(existing, recipe, anyLanguage, deps);
  assertEquals(calls, ['read:c1']);
  assertEquals(cardSaves, []);
  assertEquals(remembered[0].he?.title, 'מרק');
  assertEquals(outcome.reusedFromCard.sort(), ['ar', 'es', 'he', 'ru']);
  assertEquals(outcome.calls, 0);
});

Deno.test('a card missing one language: only that one is made, and the cook gets all four', async () => {
  const { deps, calls, remembered } = fake(sameCard({ he: content('מרק'), ar: content('شوربة'), ru: content('Суп') }));
  await translationsAfterExtract(existing, recipe, anyLanguage, deps);
  assertEquals(calls.filter((c) => c.startsWith('translate')), ['translate:Lentil Soup:es']);
  assertEquals(Object.keys(remembered[0]).sort(), ['ar', 'es', 'he', 'ru']);
});

Deno.test("a card with other text: its own missing languages, and the cook's recipe on its own", async () => {
  const other: CardTranslationsState = {
    id: 'c1',
    text: { ...recipe, ingredients: [{ name: 'red lentils', quantity: 2, unit: 'cup' }] },
    translations: { he: content('מרק'), ar: content('شوربة'), ru: content('Суп'), es: content('Sopa') },
  };
  const { deps, calls, cardSaves, remembered } = fake(other);
  const outcome = await translationsAfterExtract(existing, recipe, anyLanguage, deps);
  assertEquals(cardSaves, []);
  assertEquals(calls.filter((c) => c.startsWith('translate')).length, 4);
  assertEquals(remembered[0].he?.title, 'Lentil soup (he)');
  assertEquals(outcome.sharedWithCard, false);
  assertEquals(outcome.reusedFromCard, []);
});

Deno.test('a guest: the card is translated, nothing is handed to a copy', async () => {
  const { deps, cardSaves, remembered } = fake(sameCard());
  const outcome = await translationsAfterExtract(published, recipe, { userId: null, appLanguage: 'he' }, deps);
  assertEquals(cardSaves.length, 4);
  assertEquals(remembered, []);
  assertEquals(outcome.cookLanguages, []);
});

Deno.test('a guest with no card: no model call', async () => {
  const { deps, calls } = fake(null);
  await translationsAfterExtract(skipped, recipe, { userId: null, appLanguage: 'he' }, deps);
  assertEquals(calls, []);
});

Deno.test('no card (the cook does not share): the recipe on its own, for the cook', async () => {
  const { deps, calls, remembered } = fake(null);
  const outcome = await translationsAfterExtract(skipped, recipe, anyLanguage, deps);
  assertEquals(calls.filter((c) => c.startsWith('translate')).length, 4);
  assertEquals(Object.keys(remembered[0]).sort(), ['ar', 'es', 'he', 'ru']);
  assertEquals(outcome.cardId, null);
});

Deno.test('adapted to the kitchen (PIN-218): only the app language, for the cook alone', async () => {
  const { deps, calls, cardSaves, remembered } = fake(sameCard());
  const outcome = await translationsAfterExtract(null, recipe, hebrewApp, deps);
  assertEquals(calls.filter((c) => c.startsWith('translate')).length, 1);
  assertEquals(cardSaves, []);
  assertEquals(Object.keys(remembered[0]), ['he']);
  assertEquals(outcome.cardId, null);
});

Deno.test("a Hebrew recipe labelled English: Hebrew is its own language, and isn't made", async () => {
  const hebrew = {
    title: 'מרק עדשים',
    source_language: 'en',
    ingredients: [{ name: 'עדשים כתומות', quantity: 1, unit: 'כוס' }],
    instructions: [{ step: 1, text: 'מבשלים את העדשים עד שהן רכות לגמרי.' }],
  };
  const { deps, calls } = fake(null);
  await translationsAfterExtract(skipped, hebrew, anyLanguage, deps);
  assertEquals(calls.map((c) => c.split(':').at(-1)).sort(), ['ar', 'en', 'es', 'ru']);
});

Deno.test('a failed language is reported; the others still reach the card and the cook', async () => {
  const { deps, cardSaves, remembered } = fake(sameCard(), ['ru']);
  const outcome = await translationsAfterExtract(published, recipe, anyLanguage, deps);
  assertEquals(cardSaves.length, 3);
  assertEquals(Object.keys(remembered[0]).sort(), ['ar', 'es', 'he']);
  assertEquals(outcome.failed, ['card/ru: timeout']);
});

Deno.test('a hidden or vanished card (null): the cook still gets a translation', async () => {
  const { deps, cardSaves, remembered } = fake(null);
  await translationsAfterExtract(existing, recipe, anyLanguage, deps);
  assertEquals(cardSaves, []);
  assertEquals(Object.keys(remembered[0]).length, 4);
});

Deno.test('nothing to translate (no ingredients or steps): no call, nothing handed over', async () => {
  const { deps, calls, remembered } = fake(null);
  await translationsAfterExtract(skipped, { title: 'Soup', ingredients: [], instructions: [] }, anyLanguage, deps);
  assertEquals(calls, []);
  assertEquals(remembered, []);
});

Deno.test("PIN-205, a recipe that isn't on the Hub: only the cook's app language", async () => {
  const { deps, calls, remembered } = fake(null);
  const outcome = await translationsAfterExtract(skipped, recipe, hebrewApp, deps);
  assertEquals(calls, ['translate:Lentil soup:he']);
  assertEquals(Object.keys(remembered[0]), ['he']);
  assertEquals(outcome.cookLanguages, ['he']);
});

Deno.test("PIN-205, a recipe of the cook's own already in their app language: no call", async () => {
  const { deps, calls, remembered } = fake(null);
  await translationsAfterExtract(skipped, recipe, { userId: 'u1', appLanguage: 'en' }, deps);
  assertEquals(calls, []);
  assertEquals(remembered, []);
});

Deno.test("PIN-205, the card has other text: the card gets every language, the cook's recipe only theirs", async () => {
  const { deps, calls, cardSaves, remembered } = fake({
    id: 'c1',
    text: { ...recipe, title: 'Red lentil soup' },
    translations: { ar: content('شوربة'), ru: content('Суп'), es: content('Sopa') },
  });
  await translationsAfterExtract(existing, recipe, hebrewApp, deps);
  assertEquals(calls.filter((c) => c.startsWith('translate')).sort(), [
    'translate:Lentil soup:he',
    'translate:Red lentil soup:he',
  ]);
  assertEquals(cardSaves, ['c1/he:Red lentil soup (he)']);
  assertEquals(remembered[0].he?.title, 'Lentil soup (he)');
});

Deno.test('PIN-205, a Hub card with the same text still gets every app language, whatever the cook reads', async () => {
  const { deps, cardSaves, remembered } = fake(sameCard());
  await translationsAfterExtract(published, recipe, hebrewApp, deps);
  assertEquals(cardSaves.length, 4);
  assertEquals(Object.keys(remembered[0]).sort(), ['ar', 'es', 'he', 'ru']);
});

Deno.test("PIN-252, the cook's language was made before the answer: it is kept, not made again", async () => {
  const { deps, calls, remembered } = fake(null);
  const outcome = await translationsAfterExtract(skipped, recipe, hebrewApp, deps, { he: content('מרק עדשים') });
  assertEquals(calls, []);
  assertEquals(remembered[0].he?.title, 'מרק עדשים');
  assertEquals(outcome.cookLanguages, ['he']);
  assertEquals(outcome.madeBefore, ['he']);
  assertEquals(outcome.calls, 0);
});

Deno.test('PIN-252, a card with the same text takes it too, and only the other languages are made', async () => {
  const { deps, calls, cardSaves, remembered } = fake(sameCard());
  const outcome = await translationsAfterExtract(published, recipe, hebrewApp, deps, { he: content('מרק עדשים') });
  assertEquals(calls.filter((c) => c.startsWith('translate')).map((c) => c.split(':').at(-1)).sort(), ['ar', 'es', 'ru']);
  assertEquals(cardSaves.includes('c1/he:מרק עדשים'), true);
  assertEquals(remembered[0].he?.title, 'מרק עדשים');
  assertEquals(outcome.madeBefore, ['he']);
  assertEquals(outcome.calls, 3);
});

Deno.test("PIN-252, a card with other text is translated from its own words, not from the recipe's", async () => {
  const { deps, calls, cardSaves, remembered } = fake({
    id: 'c1',
    text: { ...recipe, title: 'Red lentil soup' },
    translations: { ar: content('شوربة'), ru: content('Суп'), es: content('Sopa') },
  });
  await translationsAfterExtract(existing, recipe, hebrewApp, deps, { he: content('מרק עדשים') });
  assertEquals(calls.filter((c) => c.startsWith('translate')), ['translate:Red lentil soup:he']);
  assertEquals(cardSaves, ['c1/he:Red lentil soup (he)']);
  assertEquals(remembered[0].he?.title, 'מרק עדשים');
});
