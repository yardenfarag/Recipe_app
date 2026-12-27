import { assertEquals } from 'jsr:@std/assert@1';
import { inRange, score, type TimelineAnswer, type TimelineCase } from './timelineScore.ts';

const stew: TimelineCase = {
  slug: 'stew',
  lang: 'en',
  title: 'Stew',
  day_before: 'yes',
  part_day_before: 'yes',
  serve: ['hot'],
  oven: true,
  oven_celsius: [160],
  work_minutes: [20, 40],
  wait_minutes: null,
};
const sushi: TimelineCase = { ...stew, slug: 'sushi', title: 'Sushi', day_before: 'no', oven: false, oven_celsius: [] };
const answer: TimelineAnswer = {
  work_minutes: 30,
  wait_minutes: 150,
  oven_minutes: 150,
  oven_celsius: 163,
  serve: 'hot',
  day_before_reason: '',
  day_before: true,
  part_day_before: '',
};

Deno.test('a right answer scores full marks', () => {
  const s = score([{ testCase: stew, answer }]);
  assertEquals([s.foundAhead, s.serve, s.oven, s.celsius, s.work, s.wait, s.wrongAhead.length], [1, 1, 1, 1, 1, 1, 0]);
});

Deno.test('saying "the day before" about a dish that will not keep is counted by name', () => {
  const s = score([{ testCase: sushi, answer }, { testCase: sushi, answer: { ...answer, day_before: false } }]);
  assertEquals([s.wrongAhead, s.notAhead, s.steady], [['Sushi'], 2, 0]);
});

Deno.test('a dish cooks disagree about is not scored', () => {
  const s = score([{ testCase: { ...sushi, day_before: 'either' }, answer }]);
  assertEquals([s.wrongAhead, s.notAhead], [[], 0]);
});

Deno.test('a failed call is wrong, but never a wrong "day before"', () => {
  const s = score([{ testCase: sushi, answer: null }, { testCase: stew, answer: null }]);
  assertEquals([s.wrongAhead.length, s.foundAhead, s.serve, s.failed], [0, 0, 0, 2]);
});

Deno.test('an invented oven temperature is wrong', () => {
  assertEquals(score([{ testCase: { ...stew, oven_celsius: [] }, answer }]).celsius, 0);
  assertEquals(score([{ testCase: { ...stew, oven_celsius: [] }, answer: { ...answer, oven_celsius: null } }]).celsius, 1);
});

Deno.test('minutes may be off by five or a fifth', () => {
  assertEquals([inRange(15, [20, 40]), inRange(14, [20, 40]), inRange(48, [20, 40]), inRange(49, [20, 40])], [true, false, true, false]);
});
