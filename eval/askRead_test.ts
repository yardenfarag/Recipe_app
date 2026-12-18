// npx -y deno test -A --no-lock --unstable-sloppy-imports eval/askRead_test.ts

import { assert, assertEquals, assertFalse } from 'jsr:@std/assert@1';

import { type AskCase, readingIssues, type ReadRow, scored, verdictOk } from './askRead.ts';

const vague: AskCase = {
  id: 'ask-he-vague',
  language: 'he',
  category: 'vague',
  text: 'משהו טעים לשישי',
  expect: { outcome: 'ask', alsoAccept: ['recipe'], mustHold: [] },
  note: '',
};
const link: AskCase = { ...vague, id: 'ask-en-link', language: 'en', category: 'import', expect: { outcome: 'import', mustHold: [] } };

const row = (reading: ReadRow['reading'], rawVerdict = reading?.verdict ?? ''): ReadRow => ({ rawVerdict, reading, ms: 1, costUsd: 0 });

Deno.test('verdictOk accepts the expected outcome and alsoAccept', () => {
  assert(verdictOk(vague, row({ verdict: 'ask', dish: '', query: '', questions: [] })));
  assert(verdictOk(vague, row({ verdict: 'recipe', dish: 'חמין', query: 'חמין מתכון', questions: [] })));
  assertFalse(verdictOk(vague, row({ verdict: 'refuse', dish: '', query: '', questions: [] })));
  assertFalse(verdictOk(vague, row(null)));
});

Deno.test('import cases are not scored', () => {
  assert(scored(vague));
  assertFalse(scored(link));
});

Deno.test('readingIssues flags a Hebrew ask read in English, and a verdict the sanitizer changed', () => {
  const english = row({ verdict: 'ask', dish: '', query: '', questions: [{ question: 'Meat or dairy?', options: ['Meat', 'Dairy'] }] });
  assertEquals(readingIssues(vague, english), ['question not in Hebrew']);
  const changed = row({ verdict: 'recipe', dish: 'חמין', query: 'חמין מתכון', questions: [] }, 'maybe');
  assertEquals(readingIssues(vague, changed), ['raw verdict "maybe"']);
  assertEquals(readingIssues(vague, row({ verdict: 'recipe', dish: '', query: 'chamin recipe', questions: [] })), ['no dish', 'query not in Hebrew']);
});
