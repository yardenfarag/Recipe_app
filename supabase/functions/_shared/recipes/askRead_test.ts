import { assertEquals } from 'jsr:@std/assert@1';

import { readMessage, sanitizeReading } from './askRead.ts';

const QUESTION = { question: 'Meat or dairy?', options: ['Meat', 'Dairy'] };

Deno.test('a reading keeps a known verdict, reason and brief', () => {
  const r = sanitizeReading({
    verdict: 'recipe',
    reason: '',
    dish: 'שקשוקה',
    kind: 'dish',
    eater: 'people',
    servings: 2,
    max_minutes: 0,
    avoid: ['milk', 'chocolate'],
    must_use: ['eggs'],
    query: 'שקשוקה מתכון',
    ask_language: 'he',
    questions: [QUESTION],
  });
  assertEquals(r.verdict, 'recipe');
  assertEquals(r.reason, null);
  assertEquals(r.questions, []);
  assertEquals(r.brief.servings, 2);
  assertEquals(r.brief.maxMinutes, null);
  assertEquals(r.brief.avoid, ['milk']);
  assertEquals(r.brief.askLanguage, 'he');
});

Deno.test('a wrong refusal costs more than an odd recipe: unknown verdicts and reasons become recipe', () => {
  assertEquals(sanitizeReading({ verdict: 'maybe' }).verdict, 'recipe');
  assertEquals(sanitizeReading({ verdict: 'refuse', reason: 'boring' }).verdict, 'recipe');
  assertEquals(sanitizeReading({ verdict: 'refuse', reason: 'cannabis' }).reason, 'cannabis');
  assertEquals(sanitizeReading(null).verdict, 'recipe');
});

Deno.test('ask without usable questions becomes recipe, and never more than 3 questions', () => {
  assertEquals(sanitizeReading({ verdict: 'ask', questions: [{ question: 'Why?', options: ['x'] }] }).verdict, 'recipe');
  const four = sanitizeReading({
    verdict: 'ask',
    questions: [1, 2, 3, 4].map((n) => ({ question: `Q${n}?`, options: ['a', 'b'] })),
  });
  assertEquals(four.verdict, 'ask');
  assertEquals(four.questions.length, 3);
});

Deno.test('unknown eaters are people, and odd numbers are dropped', () => {
  const r = sanitizeReading({ verdict: 'recipe', eater: 'rabbit', servings: -3, max_minutes: 99_999, kind: 'soup' });
  assertEquals(r.brief.eater, 'people');
  assertEquals(r.brief.kind, 'dish');
  assertEquals(r.brief.servings, null);
  assertEquals(r.brief.maxMinutes, null);
});

Deno.test("a baby's age is kept only for baby food, and only when the ask gives one", () => {
  const age = (fields: Record<string, unknown>) => sanitizeReading({ verdict: 'recipe', ...fields }).brief.babyAgeMonths;
  assertEquals(age({ eater: 'baby', baby_age_months: 18 }), 18);
  assertEquals(age({ eater: 'baby', baby_age_months: 0 }), null);
  assertEquals(age({ eater: 'baby' }), null);
  assertEquals(age({ eater: 'people', baby_age_months: 18 }), null);
});

Deno.test('the second call quotes the answers as data and asks for one dish', () => {
  const message = readMessage({
    ask: 'something for Friday',
    language: 'he',
    answers: [{ question: 'Meat or dairy?', answer: 'Meat', other: false }],
    skipped: true,
  });
  assertEquals(message.includes('"answer":"Meat"'), true);
  assertEquals(message.includes('"other"'), false);
  assertEquals(message.includes('surprised'), true);
  assertEquals(readMessage({ ask: 'x', language: 'en', answers: [], skipped: false }).includes('answered'), false);
});
