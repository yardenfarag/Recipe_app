/**
 * The `courses` task (PIN-224): when would you serve this recipe to guests? A small model call that says whether a
 * recipe is a starter, a main, a side and/or a dessert, so the event menu (PIN-223) knows what to suggest where.
 *
 * It never throws. Any failure gives `courses: null`, which means "not checked yet"; `[]` means checked, and no
 * course fits (a breakfast, a drink, a sauce, a snack).
 *
 * The same call says whether it is a treat for a dog or a cat (PIN-243), for recipes with no Hub card: a card's own
 * answer comes from the check before it is public (hubModeration.ts).
 */

import { generateLlmJson } from '../../llm/llmClient.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import type { PetKey } from '../petTreats.ts';
import { buildDietsUserText, type DietsRecipeInput, ingredientLines } from './recipeDiets.ts';

/** In the order a meal is served. Stored in recipe_cards.courses and recipes.courses (a database check lists them too). */
export const COURSE_KEYS = ['starter', 'main', 'side', 'dessert'] as const;

export type CourseKey = (typeof COURSE_KEYS)[number];

export type CoursesRecipeInput = DietsRecipeInput & { servings?: unknown };

export type DeriveCoursesResult = {
  courses: CourseKey[] | null;
  /** The pets it is a treat for; `courses` is empty then. Null = food for people, or not checked. */
  treatFor: PetKey[] | null;
  usages: LlmUsageSnapshot[];
  error?: string;
};

export const COURSES_SYSTEM_PROMPT = `You decide which course of a dinner a recipe belongs to.
The question: "If you cooked this for guests, when would you serve it?"
Answer each key with true or false, each on its own. All four false is a common and valid answer.

Courses:
- course_starter: savoury, and normally served in small portions before the main, or shared as a dip or small plate. For example dips (hummus, baba ganoush, tzatziki, labneh), bruschetta, spring rolls, gazpacho, stuffed mushrooms, deviled eggs, a light salad.
- course_main: savoury, and filling enough to be the centre of the meal. For example roast or slow-cooked meat, roast chicken, lasagna, curry, beef stew, risotto, a pasta dish, chicken Caesar salad.
- course_side: savoury, and normally eaten next to a main. For example mashed potatoes, rice, roasted vegetables, fries, dinner rolls.
- course_dessert: sweet, and you would serve it after dinner. For example cake, brownies, cookies, mousse, fruit tart, truffles, doughnuts.

None of them: breakfasts, drinks, sauces, dressings, condiments, pickles, snacks and sandwich bread.

Dishes people disagree on. Use these answers:
- Creamy or vegetable soup without meat: starter and main. Cold soup such as gazpacho: starter only.
- Soup or stew with meat, chicken, noodles, or mostly beans or lentils: main only, even when it is creamy.
- Green, vegetable, bean or lentil salad: starter and side.
- Salad with chicken, meat, fish, seafood or pasta: main only.
- Latkes, savoury potato pancakes and vegetable fritters: starter and side.
- Chicken wings, dumplings, stuffed vine leaves, garlic shrimp, mussels: starter and main.
- Filled savoury pastry such as spanakopita, bourekas and börek: starter and main.
- Quiche and savoury pie: main only.
- Burgers, wraps, tacos, sandwiches with a hot filling, and pizza: main only.
- Focaccia, garlic bread, cornbread and dinner rolls: side only. Sandwich loaves, bagels and crackers: none.
- Dal, chickpea curry, baked beans and similar bean dishes: main, and also side when usually served next to other dishes.
- Cooked dishes of only vegetables, such as stewed green beans or aloo gobi: side only.
- Shakshuka, frittata and Spanish tortilla: main only. Scrambled eggs, menemen, omelettes and egg muffins: none.
- Cookies, sweet bars, truffles and doughnuts: dessert. Banana bread, muffins, scones, cinnamon rolls, coffee cake, pancakes, waffles, granola, chia pudding, overnight oats, energy or protein balls, and icing: none.

Treats for pets:
- for_dogs: true only when the recipe itself says it is made for dogs to eat, such as homemade dog biscuits. for_cats: the same for cats.
- A dish for people that a dog or cat may taste, also one called dog-friendly or cat-friendly, is not a treat for a pet: both false. Names that only sound like it are food for people: hot dog, corn dog, puppy chow, cat's tongue cookies.
- A treat for a pet is none of the four courses.

Rules:
- Judge the dish as written, and by the habits of its own cuisine. The recipe can be in any language.
- Two courses are right only when the dish is commonly served both ways. Being able to eat a bigger or smaller portion is not a reason.
- Sweet is not enough for dessert, and small is not enough for starter: crackers, roasted nuts and chips are snacks.
- A main and a dessert are never the same recipe.
- The servings are a hint only and are often wrong. Never decide on them alone.
- When it is not clear, answer false.
- Return ONLY data matching the schema.`;

const COURSE_PREFIX = 'course_';
const COURSES_SCHEMA_KEYS = [...COURSE_KEYS.map((key) => `${COURSE_PREFIX}${key}`), 'for_dogs', 'for_cats'];

/** Flat, with a required boolean per course and pet: nested objects get dropped by the model (see DIETS_SCHEMA). */
export const COURSES_SCHEMA = {
  type: 'object',
  properties: Object.fromEntries(COURSES_SCHEMA_KEYS.map((key) => [key, { type: 'boolean' }])),
  required: COURSES_SCHEMA_KEYS,
};

/** The recipe as the diets check sends it, plus its servings. The tags are left out: courses are what replaces them. */
export function buildCoursesUserText(recipe: CoursesRecipeInput): string {
  const servings = typeof recipe.servings === 'number' && Number.isFinite(recipe.servings) && recipe.servings > 0
    ? recipe.servings
    : null;
  const text = buildDietsUserText(recipe);
  return servings === null ? text : `${text}\n\nServings: ${servings}`;
}

/**
 * The courses the model says yes to, in COURSE_KEYS order, and the pets it is a treat for. Null when any answer is
 * missing: an empty list means "no course fits", so a half answer must not look like one.
 */
export function sanitizeCourses(value: unknown): { courses: CourseKey[]; treatFor: PetKey[] | null } | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const answer = value as Record<string, unknown>;
  if (!COURSES_SCHEMA_KEYS.every((key) => typeof answer[key] === 'boolean')) return null;
  const treatFor: PetKey[] = [...(answer.for_dogs ? ['dog' as const] : []), ...(answer.for_cats ? ['cat' as const] : [])];
  if (treatFor.length > 0) return { courses: [], treatFor };
  return { courses: COURSE_KEYS.filter((key) => answer[`${COURSE_PREFIX}${key}`] === true), treatFor: null };
}

export async function deriveRecipeCourses(
  recipe: CoursesRecipeInput,
  options: { timeoutMs?: number } = {},
): Promise<DeriveCoursesResult> {
  // Nothing to judge: leave it as not checked.
  if (ingredientLines(recipe).length === 0) return { courses: null, treatFor: null, usages: [] };
  try {
    const { data, usage } = await generateLlmJson<unknown>({
      kind: 'courses',
      systemPrompt: COURSES_SYSTEM_PROMPT,
      parts: [{ text: buildCoursesUserText(recipe) }],
      responseSchema: COURSES_SCHEMA,
      // Runs after the response, like the diets check, so a wait costs no one.
      timeoutMs: options.timeoutMs ?? 25_000,
      attemptTimeoutMs: 8_000,
      maxOutputTokens: 200,
      context: 'recipeCourses.ts: deriveRecipeCourses',
    });
    const found = sanitizeCourses(data);
    return found === null
      ? { courses: null, treatFor: null, usages: [usage], error: 'courses_incomplete' }
      : { ...found, usages: [usage] };
  } catch (error) {
    console.warn('[courses] derive failed; leaving the recipe unchecked', error);
    return {
      courses: null,
      treatFor: null,
      usages: [],
      error: error instanceof Error ? error.message.slice(0, 200) : 'courses_failed',
    };
  }
}
