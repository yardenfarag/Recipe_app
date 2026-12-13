// npx -y deno test -A --no-lock eval/courses_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import { COURSE_KEYS, type CourseKey } from '../supabase/functions/_shared/recipes/enrich/recipeCourses.ts';
import { type CourseAnswer, loadCourseCases, scoreCourse } from './courses.ts';

const answer = (title: string, label: CourseKey[], courses: CourseKey[] | null): CourseAnswer => ({
  testCase: { slug: title, lang: 'en', title, courses: label, set: 'tune' },
  courses,
});

Deno.test('scoreCourse counts a wrong yes, a wrong no and an unchecked recipe against the course', () => {
  const answers = [
    answer('stew', ['main'], ['main']),
    answer('granola', [], []),
    answer('crackers', [], ['main']),
    answer('lasagna', ['main'], []),
    answer('unchecked', [], null),
  ];
  const score = scoreCourse('main', answers);
  assertEquals(score, { agreement: 0.4, extra: ['crackers'], missed: ['lasagna'], labelled: 2 });
});

Deno.test('the labelled set has no repeats and only known courses, with enough of each in both sets', async () => {
  const cases = await loadCourseCases();
  assertEquals(new Set(cases.map((c) => c.slug)).size, cases.length);
  assertEquals(cases.flatMap((c) => c.courses).filter((c) => !COURSE_KEYS.includes(c)), []);
  for (const set of ['tune', 'holdout'] as const) {
    for (const key of COURSE_KEYS) {
      assertEquals(cases.filter((c) => c.set === set && c.courses.includes(key)).length >= 10, true, `${set} ${key}`);
    }
  }
});
