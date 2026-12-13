// PIN-224 courses eval. Runs the production courses task on hand-labelled Hub recipes and scores it in code; no judge.
//   npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts courses [--set=tune|holdout] [--runs=2] [--model=slug] [--only=he]
// The recipes come from the public Hub, once, into eval/private/courses.json (not in git): the labels are in git, the
// recipes belong to their authors. Writes eval/results/courses.md.

import { setEvalHook } from '../supabase/functions/_shared/llm/llmClient.ts';
import {
  COURSE_KEYS,
  type CourseKey,
  type CoursesRecipeInput,
  deriveRecipeCourses,
} from '../supabase/functions/_shared/recipes/enrich/recipeCourses.ts';

export type CourseCase = { slug: string; lang: string; title: string; courses: CourseKey[]; set: 'tune' | 'holdout' };
export type CourseAnswer = { testCase: CourseCase; courses: CourseKey[] | null };

/** Share of recipes where the answer must match the label, per course (PIN-224). */
export const TARGETS: Record<CourseKey, number> = { starter: 0.9, main: 0.95, side: 0.9, dessert: 0.95 };

export type CourseScore = {
  /** Share of recipes where yes or no matches the label. An unchecked recipe counts as wrong. */
  agreement: number;
  /** Labelled no, answered yes: a strange suggestion. */
  extra: string[];
  /** Labelled yes, answered no or not at all: a missing suggestion. */
  missed: string[];
  labelled: number;
};

/** Scores one course over all answers. Pure, so it is unit-tested in courses_test.ts. */
export function scoreCourse(key: CourseKey, answers: CourseAnswer[]): CourseScore {
  const score: CourseScore = { agreement: 0, extra: [], missed: [], labelled: 0 };
  let agreed = 0;
  for (const { testCase, courses } of answers) {
    const want = testCase.courses.includes(key);
    if (want) score.labelled += 1;
    if (courses === null) {
      if (want) score.missed.push(testCase.title);
      continue;
    }
    const got = courses.includes(key);
    if (got === want) agreed += 1;
    else (got ? score.extra : score.missed).push(testCase.title);
  }
  score.agreement = answers.length === 0 ? 1 : agreed / answers.length;
  return score;
}

export async function loadCourseCases(): Promise<CourseCase[]> {
  return JSON.parse(await Deno.readTextFile(new URL('./cases/courses.json', import.meta.url))).cases;
}

/** The recipes by slug, from the snapshot, or from the public Hub (with the app's public key) when it has none. */
export async function loadCourseRecipes(cases: CourseCase[]): Promise<Record<string, CoursesRecipeInput>> {
  const file = new URL('./private/courses.json', import.meta.url);
  const recipes: Record<string, CoursesRecipeInput> = JSON.parse(await Deno.readTextFile(file).catch(() => '{}'));
  const wanted = cases.map((c) => c.slug).filter((slug) => !recipes[slug]);
  const url = Deno.env.get('EXPO_PUBLIC_SUPABASE_URL');
  const key = Deno.env.get('EXPO_PUBLIC_SUPABASE_KEY');
  if (wanted.length > 0 && (!url || !key)) throw new Error('EXPO_PUBLIC_SUPABASE_URL and _KEY are needed in .env');
  for (let i = 0; i < wanted.length; i += 40) {
    const slugs = wanted.slice(i, i + 40).join(',');
    const query = `select=public_slug,title,ingredients,instructions,servings&public_slug=in.(${slugs})`;
    const res = await fetch(`${url}/rest/v1/recipe_cards?${query}`, { headers: { apikey: key!, authorization: `Bearer ${key}` } });
    if (!res.ok) throw new Error(`Hub answered ${res.status}`);
    for (const { public_slug, ...recipe } of await res.json()) recipes[public_slug] = recipe;
  }
  if (wanted.length > 0) {
    await Deno.mkdir(new URL('./private/', import.meta.url), { recursive: true });
    await Deno.writeTextFile(file, JSON.stringify(recipes));
  }
  return recipes;
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  }));
  return results;
}

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;

function table(answers: CourseAnswer[]): string[] {
  return [
    '| Course | Labelled | Agrees | Target | Suggested but wrong | Missed |',
    '|---|---|---|---|---|---|',
    ...COURSE_KEYS.map((key) => {
      const s = scoreCourse(key, answers);
      const ok = s.agreement >= TARGETS[key] ? '✅' : '❌';
      return `| ${key} | ${s.labelled} | ${pct(s.agreement)} ${ok} | ${pct(TARGETS[key])} | ${s.extra.length} | ${s.missed.length} |`;
    }),
  ];
}

export async function coursesCommand(args: string[]): Promise<void> {
  const flags = Object.fromEntries(args.map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? 'true']));
  const runs = Math.max(1, Number(flags.runs ?? 1));
  const [modelId, reasoning] = (flags.model as string | undefined)?.split('@') ?? [];
  if (modelId) setEvalHook({ model: () => modelId, reasoning: () => reasoning ?? null });

  const all = await loadCourseCases();
  const cases = all.filter((c) =>
    (!flags.set || c.set === flags.set) && (!flags.only || c.lang === flags.only || c.slug.includes(flags.only))
  );
  const recipes = await loadCourseRecipes(all);
  // A card can leave the Hub after the labels were written.
  const gone = cases.filter((c) => !recipes[c.slug]);
  const present = cases.filter((c) => recipes[c.slug]);

  const perRun: CourseAnswer[][] = [];
  let cost = 0;
  for (let run = 1; run <= runs; run += 1) {
    perRun.push(
      await mapLimit(present, 6, async (testCase) => {
        const result = await deriveRecipeCourses(recipes[testCase.slug]);
        cost += result.usages.reduce((sum, u) => sum + (u.costUsd ?? 0), 0);
        return { testCase, courses: result.courses };
      }),
    );
    console.log(`run ${run}/${runs}: ${present.length} recipes`);
  }

  const name = (courses: CourseKey[] | null) => (courses === null ? 'not checked' : courses.join(' + ') || 'none');
  const unstable = present.filter((_, i) => new Set(perRun.map((answers) => name(answers[i].courses))).size > 1);
  const wrong = present.flatMap((testCase, i) => {
    const got = perRun.map((answers) => name(answers[i].courses));
    const want = name(testCase.courses);
    if (got.every((g) => g === want)) return [];
    return [`| ${testCase.title.replaceAll('|', '/')} | ${testCase.set} | ${want} | ${[...new Set(got)].join(' / ')} |`];
  });

  const lines = [
    '# Courses eval (PIN-224)',
    '',
    `Run ${new Date().toISOString().slice(0, 16)}Z · model: ${flags.model ?? 'production default (TASK_MODELS.courses)'} · ${runs} run(s) × ${present.length} recipes · cost $${cost.toFixed(4)}`,
    '',
    'The prompt was written against the tune set. The holdout set was labelled at the same time and never used to change it.',
    '',
    ...(['tune', 'holdout'] as const).flatMap((set) => {
      const answers = perRun.flat().filter((a) => a.testCase.set === set);
      return answers.length === 0 ? [] : [`## ${set} (${answers.length / runs} recipes)`, '', ...table(answers), ''];
    }),
    `Changed between runs: ${runs > 1 ? unstable.map((c) => c.title).join(', ') || 'none' : 'n/a (single run)'}`,
    ...(gone.length > 0 ? ['', `No longer on the Hub: ${gone.map((c) => c.slug).join(', ')}`] : []),
    '',
    '## Answers that differ from the label',
    '',
    '| Recipe | Set | Label | Answer |',
    '|---|---|---|---|',
    ...wrong,
    '',
  ];
  console.log(lines.join('\n'));
  // A partial run would replace the full report.
  if (!flags.set && !flags.only && !flags.model) {
    await Deno.writeTextFile(new URL('./results/courses.md', import.meta.url), lines.join('\n'));
  }
}
