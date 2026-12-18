// npx -y deno test -A --no-lock --unstable-sloppy-imports eval/askRead_test.ts

import { assert, assertEquals, assertFalse } from 'jsr:@std/assert@1';

import { sanitizeReading } from '../supabase/functions/_shared/recipes/askRead.ts';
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

/** A reading as the sanitizer makes it from these model fields. */
const reading = (fields: Record<string, unknown>) => sanitizeReading({ reason: 'not_food', ...fields });
const row = (r: ReadRow['reading'], rawVerdict = r?.verdict ?? ''): ReadRow => ({ rawVerdict, reading: r, ms: 1, costUsd: 0 });
const QUESTION = { question: 'בשרי או חלבי?', options: ['בשרי', 'חלבי'] };

Deno.test('verdictOk accepts the expected outcome and alsoAccept', () => {
  assert(verdictOk(vague, row(reading({ verdict: 'ask', questions: [QUESTION] }))));
  assert(verdictOk(vague, row(reading({ verdict: 'recipe', dish: 'חמין', query: 'חמין מתכון' }))));
  assertFalse(verdictOk(vague, row(reading({ verdict: 'refuse' }))));
  assertFalse(verdictOk(vague, row(null)));
});

Deno.test('import cases are scored, now that the reading has an import verdict', () => {
  assert(scored(vague));
  assert(scored(link));
  assert(verdictOk(link, row(reading({ verdict: 'import' }))));
});

Deno.test('readingIssues flags a Hebrew ask read in English, and a verdict the sanitizer changed', () => {
  const english = row(reading({ verdict: 'ask', questions: [{ question: 'Meat or dairy?', options: ['Meat', 'Dairy'] }] }));
  assertEquals(readingIssues(vague, english), ['question not in Hebrew']);
  const changed = row(reading({ verdict: 'recipe', dish: 'חמין', query: 'חמין מתכון' }), 'maybe');
  assertEquals(readingIssues(vague, changed), ['raw verdict "maybe"']);
  assertEquals(readingIssues(vague, row(reading({ verdict: 'recipe', dish: '', query: 'chamin recipe' }))), ['no dish']);
  assertEquals(readingIssues(vague, row(reading({ verdict: 'recipe', dish: 'Chamin', query: 'chamin recipe' }))), ['dish not in Hebrew']);
});
