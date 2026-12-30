import { assertEquals } from 'jsr:@std/assert@1';

import type { TranslateRecipeInput } from '../translateRecipe.ts';
import type { TranslationContent } from '../translationTargets.ts';
import {
  IMPORT_TRANSLATION_WAIT_MS,
  importTranslationAnswer,
  type ImportTranslationDeps,
  importTranslationTarget,
  MIN_IMPORT_TRANSLATION_MS,
  translateForImport,
} from './importTranslation.ts';

const recipe = {
  title: 'Lentil soup',
  source_language: 'en',
  ingredients: [{ name: 'red lentils', quantity: 1, unit: 'cup' }, { name: 'onion', quantity: 1, unit: '' }],
  instructions: [{ step: 1, text: 'Chop the onion and fry it until soft.' }, { step: 2, text: 'Add the lentils and simmer.' }],
};

const hebrew = {
  title: 'מרק עדשים',
  source_language: 'en',
  ingredients: [{ name: 'עדשים כתומות', quantity: 1, unit: 'כוס' }],
  instructions: [{ step: 1, text: 'מבשלים את העדשים עד שהן רכות לגמרי.' }],
};

const waiting = { userId: 'u1', appLanguage: 'he', waits: true } as const;

function fake(translate?: ImportTranslationDeps['translate']) {
  const timeouts: number[] = [];
  const remembered: [string, TranslationContent][] = [];
  const logged: Parameters<ImportTranslationDeps['log']>[0][] = [];
  const deps: ImportTranslationDeps = {
    translate: (input: TranslateRecipeInput, timeoutMs: number) => {
      timeouts.push(timeoutMs);
      return translate
        ? translate(input, timeoutMs)
        : Promise.resolve({
          title: `${input.title} (${input.targetLanguage})`,
          ingredients: input.ingredients,
          instructions: input.instructions,
          usage: { model: 'm' } as never,
        });
    },
    remember: (language, content) => {
      remembered.push([language, content]);
      return Promise.resolve(0);
    },
    log: (row) => {
      logged.push(row);
      return Promise.resolve(null);
    },
  };
  return { deps, timeouts, remembered, logged };
}

Deno.test('an app that waits gets the recipe in its language', () => {
  assertEquals(importTranslationTarget(recipe, waiting), { from: 'en', to: 'he' });
});

Deno.test('no translation is owed when nobody waits, nobody is signed in, or the recipe is in the language', () => {
  assertEquals(importTranslationTarget(recipe, { ...waiting, waits: false }), null);
  assertEquals(importTranslationTarget(recipe, { ...waiting, userId: null }), null);
  assertEquals(importTranslationTarget(recipe, { ...waiting, appLanguage: null }), null);
  assertEquals(importTranslationTarget(recipe, { ...waiting, appLanguage: 'en' }), null);
  // Labelled English, written in Hebrew: Hebrew is its own language.
  assertEquals(importTranslationTarget(hebrew, waiting), null);
  assertEquals(importTranslationTarget(hebrew, { ...waiting, appLanguage: 'en' }), { from: 'he', to: 'en' });
  assertEquals(importTranslationTarget({ title: 'Soup', ingredients: [], instructions: [] }, waiting), null);
});

Deno.test('the translation is kept for the saved copy and logged before it is handed back', async () => {
  const { deps, timeouts, remembered, logged } = fake();
  const made = await translateForImport(recipe, 'he', 120_000, deps);
  assertEquals(made.status, 'ok');
  assertEquals(made.status === 'ok' && made.content.title, 'Lentil soup (he)');
  assertEquals(timeouts, [IMPORT_TRANSLATION_WAIT_MS]);
  assertEquals(remembered.map(([language, content]) => [language, content.title]), [['he', 'Lentil soup (he)']]);
  assertEquals(logged.map((row) => row.status), ['ok']);
});

Deno.test('an import near its deadline gives the translation only the time that is left', async () => {
  const { deps, timeouts } = fake();
  await translateForImport(recipe, 'he', 12_000, deps);
  assertEquals(timeouts, [12_000]);
});

Deno.test('too little time left: not started, and said to have run out of time', async () => {
  const { deps, timeouts, remembered, logged } = fake();
  assertEquals(await translateForImport(recipe, 'he', MIN_IMPORT_TRANSLATION_MS - 1, deps), {
    status: 'failed',
    language: 'he',
    code: 'translation_timeout',
  });
  assertEquals([timeouts, remembered, logged], [[], [], []]);
});

Deno.test('a failed or timed-out call is reported, never thrown, and nothing is kept', async () => {
  const failing = fake(() => Promise.reject(new Error('Translation response omitted ingredient 2')));
  assertEquals(await translateForImport(recipe, 'he', 120_000, failing.deps), {
    status: 'failed',
    language: 'he',
    code: 'translation_failed',
  });
  assertEquals(failing.remembered, []);
  assertEquals(failing.logged.map(({ status, timedOut }) => [status, timedOut]), [['error', false]]);

  const slow = fake(() => Promise.reject(new Error('LLM request failed (timedOut=true, model=x)')));
  assertEquals((await translateForImport(recipe, 'he', 120_000, slow.deps)).status === 'failed', true);
  assertEquals(slow.logged.map(({ status, timedOut }) => [status, timedOut]), [['error', true]]);
});

Deno.test('a translation that could not be kept is still handed back', async () => {
  const { deps } = fake();
  deps.remember = () => Promise.reject(new Error('db down'));
  assertEquals((await translateForImport(recipe, 'he', 120_000, deps)).status, 'ok');
});

Deno.test('text already in the language comes back as it is, with no model call and no log row', async () => {
  const { deps, timeouts, remembered, logged } = fake();
  const made = await translateForImport(hebrew, 'he', 120_000, deps);
  assertEquals(made.status === 'ok' && made.content.title, 'מרק עדשים');
  assertEquals(timeouts, []);
  assertEquals(logged, []);
  assertEquals(remembered.length, 1);
});

Deno.test('the answer carries the text, or the reason there is none', () => {
  const content = { title: 'מרק', ingredients: [], instructions: [] };
  assertEquals(importTranslationAnswer({ status: 'ok', language: 'he', content }), {
    status: 'ok',
    language: 'he',
    translation_version: 2,
    recipe: content,
  });
  assertEquals(importTranslationAnswer({ status: 'failed', language: 'he', code: 'translation_timeout' }), {
    status: 'failed',
    language: 'he',
    code: 'translation_timeout',
  });
});
