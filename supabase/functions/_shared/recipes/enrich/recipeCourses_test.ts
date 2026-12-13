// npx deno test -A --no-lock supabase/functions/_shared/recipes/enrich/recipeCourses_test.ts

import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import {
  buildCoursesUserText,
  COURSE_KEYS,
  COURSES_SCHEMA,
  COURSES_SYSTEM_PROMPT,
  deriveRecipeCourses,
  sanitizeCourses,
} from './recipeCourses.ts';
import { completion, failure, STEAK, withModel } from '../../testing/applianceModelStub.ts';

const answer = (...yes: string[]) => Object.fromEntries(COURSE_KEYS.map((key) => [`course_${key}`, yes.includes(key)]));

Deno.test('the schema is one flat object with a required boolean per course', () => {
  assertEquals(COURSES_SCHEMA.required, ['course_starter', 'course_main', 'course_side', 'course_dessert']);
  assertEquals(Object.keys(COURSES_SCHEMA.properties), COURSES_SCHEMA.required);
});

Deno.test('sanitizeCourses returns the courses in the order they are served', () => {
  assertEquals(sanitizeCourses({ course_main: true, course_starter: true, course_side: false, course_dessert: false }), [
    'starter',
    'main',
  ]);
});

Deno.test('sanitizeCourses: four times no is an answer, a half answer is not', () => {
  assertEquals(sanitizeCourses(answer()), []);
  assertEquals(sanitizeCourses({ course_main: false }), null);
  assertEquals(sanitizeCourses({ ...answer('main'), course_side: 'yes' }), null);
  assertEquals(sanitizeCourses(['main']), null);
  assertEquals(sanitizeCourses(null), null);
});

Deno.test("the dishes Yarden settled are in the instructions, so a prompt edit can't drop them unnoticed", () => {
  for (
    const rule of [
      'vegetable soup without meat: starter and main',
      'Salad with chicken, meat, fish, seafood or pasta: main only',
      'vegetable fritters: starter and side',
      'stuffed vine leaves',
      'and pizza: main only',
      'Focaccia, garlic bread',
      'Banana bread, muffins',
      'Shakshuka, frittata and Spanish tortilla: main only',
      'spanakopita, bourekas and börek: starter and main',
      'Quiche and savoury pie: main only',
      'Cooked dishes of only vegetables',
      'Cookies, sweet bars, truffles and doughnuts: dessert',
    ]
  ) assertStringIncludes(COURSES_SYSTEM_PROMPT, rule);
});

Deno.test('buildCoursesUserText adds the servings, and leaves out the tags', () => {
  const recipe = { ...STEAK, servings: 2, tags: ['appetizer'] };
  const text = buildCoursesUserText(recipe);
  assertStringIncludes(text, 'Title: Pan-seared steak');
  assertStringIncludes(text, 'Servings: 2');
  assertEquals(text.includes('appetizer'), false);
  assertEquals(buildCoursesUserText({ ...STEAK, servings: 0 }).includes('Servings'), false);
});

Deno.test('deriveRecipeCourses returns the courses and one usage', async () => {
  await withModel([completion(answer('main'))], async (stub) => {
    const result = await deriveRecipeCourses(STEAK);
    assertEquals(result.courses, ['main']);
    assertEquals(result.usages.length, 1);
    assertEquals(result.error, undefined);
    assertEquals(stub.calls.length, 1);
  });
});

Deno.test('deriveRecipeCourses leaves the recipe unchecked on a half answer or a failed model', async () => {
  await withModel([completion({ course_main: true })], async () => {
    const result = await deriveRecipeCourses(STEAK);
    assertEquals([result.courses, result.error], [null, 'courses_incomplete']);
  });
  await withModel([failure(500), failure(500), failure(500)], async () => {
    const result = await deriveRecipeCourses(STEAK, { timeoutMs: 2_000 });
    assertEquals(result.courses, null);
    assertEquals(typeof result.error, 'string');
  });
});

Deno.test('deriveRecipeCourses skips the call when there are no ingredients', async () => {
  await withModel([], async (stub) => {
    assertEquals(await deriveRecipeCourses({ title: 'Empty', ingredients: [], instructions: [] }), { courses: null, usages: [] });
    assertEquals(stub.calls.length, 0);
  });
});
