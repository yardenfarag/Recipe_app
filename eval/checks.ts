// PIN-231 recipe check eval. Runs the production check on recipes with a known mistake and on dishes that look wrong
// but are right, and scores both in code. With --sample it runs on random Hub recipes instead, and the notes are for a
// person to read: the share of wrong ones there is the false-alarm rate that counts.
//   deno checks (eval/README.md) [--set=tune|holdout] [--runs=2] [--model=slug@low] [--only=u-] [--sample=150] [--seed=1]
// Hub recipes are read once into eval/private/checks.json (not in git): they belong to their authors.

import { setEvalHook } from '../supabase/functions/_shared/llm/llmClient.ts';
import {
  type CheckKind,
  type CheckNote,
  checkRecipeMakesSense,
  type CheckSource,
} from '../supabase/functions/_shared/recipes/enrich/recipeCheck.ts';
import { percentile, pool } from './lib.ts';

export type Edit =
  | { row: number; quantity?: number; unit?: string; name?: string }
  | { step: number; from: string; to: string }
  | { dropRow: number }
  | { dropStep: number };

export type CheckCase = {
  id: string;
  kind: 'planted' | 'real' | 'unusual';
  set: 'tune' | 'holdout';
  slug?: string;
  recipe?: CheckSource;
  edits?: Edit[];
  expect?: { rows?: number[]; steps?: number[]; kinds?: CheckKind[] };
};

type HubRecipe = CheckSource & { public_slug: string };
type RawNote = CheckNote & { sure: boolean; spoils: boolean; fine_because: string };

/** The recipe with its mistake put in. Throws when a step lacks the text to replace: the Hub card has changed. */
export function applyEdits(recipe: CheckSource, edits: Edit[] = []): CheckSource {
  const ingredients = structuredClone(recipe.ingredients) as Record<string, unknown>[];
  const instructions = structuredClone(recipe.instructions) as { text: string }[];
  for (const edit of edits) {
    if ('dropRow' in edit) ingredients.splice(edit.dropRow - 1, 1);
    else if ('dropStep' in edit) instructions.splice(edit.dropStep - 1, 1);
    else if ('step' in edit) {
      const step = instructions[edit.step - 1];
      if (!step?.text.includes(edit.from)) throw new Error(`step ${edit.step} of "${recipe.title}" has no "${edit.from}"`);
      step.text = step.text.replace(edit.from, edit.to);
    } else {
      const { row, ...change } = edit;
      Object.assign(ingredients[row - 1], change);
    }
  }
  return { ...recipe, ingredients, instructions };
}

/** Whether a note names the mistake the case has. */
export function isExpected(note: CheckNote, expect: CheckCase['expect']): boolean {
  if (!expect) return false;
  return Boolean(
    (note.row && expect.rows?.includes(note.row)) ||
      (note.step && expect.steps?.includes(note.step)) ||
      expect.kinds?.includes(note.kind),
  );
}

/** Every Hub recipe, from the snapshot, or from the public Hub (with the app's public key) the first time. */
async function loadHub(): Promise<Map<string, HubRecipe>> {
  const file = new URL('./private/checks.json', import.meta.url);
  const rows: HubRecipe[] = JSON.parse(await Deno.readTextFile(file).catch(() => '[]'));
  if (rows.length === 0) {
    const url = Deno.env.get('EXPO_PUBLIC_SUPABASE_URL');
    const key = Deno.env.get('EXPO_PUBLIC_SUPABASE_KEY');
    if (!url || !key) throw new Error('EXPO_PUBLIC_SUPABASE_URL and _KEY are needed in .env');
    for (let offset = 0;; offset += 500) {
      const query = `select=public_slug,title,servings,ingredients,instructions&order=id&limit=500&offset=${offset}`;
      const res = await fetch(`${url}/rest/v1/recipe_cards?${query}`, { headers: { apikey: key, authorization: `Bearer ${key}` } });
      if (!res.ok) throw new Error(`Hub answered ${res.status}`);
      const page: HubRecipe[] = await res.json();
      rows.push(...page);
      if (page.length < 500) break;
    }
    await Deno.mkdir(new URL('./private/', import.meta.url), { recursive: true });
    await Deno.writeTextFile(file, JSON.stringify(rows));
  }
  return new Map(rows.map((row) => [row.public_slug, row]));
}

/** The same sample for the same seed, so models are compared on the same recipes. */
export function sampleOf<T>(items: T[], count: number, seed: number): T[] {
  let state = seed;
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  return items.map((item) => ({ item, order: random() })).sort((a, b) => a.order - b.order).slice(0, count).map(({ item }) => item);
}

const pct = (part: number, all: number) => (all === 0 ? 'n/a' : `${((part / all) * 100).toFixed(0)}%`);
const place = (note: CheckNote) => `${note.kind} row ${note.row ?? '-'} step ${note.step ?? '-'}`;

export async function checksCommand(args: string[]): Promise<void> {
  const flags = Object.fromEntries(args.map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? 'true']));
  const runs = Math.max(1, Number(flags.runs ?? 1));
  const [modelId, reasoning] = (flags.model as string | undefined)?.split('@') ?? [];
  if (modelId) setEvalHook({ model: () => modelId, reasoning: () => reasoning ?? null });
  const modelName = flags.model ?? 'production';

  const hub = await loadHub();
  const times: number[] = [];
  let cost = 0;
  const check = async (recipe: CheckSource) => {
    const started = Date.now();
    const result = await checkRecipeMakesSense(recipe, { timeoutMs: 120_000 });
    times.push(Date.now() - started);
    cost += result.usages.reduce((sum, u) => sum + (u.costUsd ?? 0), 0);
    return result;
  };

  const lines = [`# Recipe check eval (PIN-231): ${modelName}`, ''];

  if (flags.sample) {
    const recipes = sampleOf([...hub.values()], Number(flags.sample), Number(flags.seed ?? 1));
    const answers = await pool(recipes, 8, async (recipe) => ({ recipe, ...(await check(recipe)) }));
    const flagged = answers.filter((a) => a.notes && a.notes.length > 0);
    const unchecked = answers.filter((a) => !a.notes).length;
    lines.push(
      `${flagged.length} of ${recipes.length} random Hub recipes got a note (${pct(flagged.length, recipes.length)}), ${unchecked} not checked`,
      '',
      ...flagged.flatMap(({ recipe, notes }) => [`- ${recipe.public_slug}`, ...notes!.map((n) => `  - ${place(n)}: ${n.message}`)]),
    );
    await Deno.writeTextFile(
      new URL(`./private/checks-sample-${modelName.replace(/[^\w.-]+/g, '_')}-${flags.seed ?? 1}.json`, import.meta.url),
      JSON.stringify(answers.map(({ recipe, notes, raw, error }) => ({ slug: recipe.public_slug, notes, raw, error })), null, 1),
    );
  } else {
    const all: CheckCase[] = JSON.parse(await Deno.readTextFile(new URL('./cases/checks.json', import.meta.url))).cases;
    const cases = all.filter((c) => (!flags.set || c.set === flags.set) && (!flags.only || c.id.includes(flags.only)));
    const jobs = Array.from({ length: runs }, () => cases).flat().map((testCase) => {
      const base = testCase.recipe ?? hub.get(testCase.slug!);
      if (!base) throw new Error(`${testCase.slug} is no longer on the Hub`);
      return { testCase, recipe: applyEdits(base, testCase.edits) };
    });
    const answers = await pool(jobs, 8, async ({ testCase, recipe }) => ({ testCase, ...(await check(recipe)) }));
    lines.push('| Set | Mistakes found | Good recipes wrongly flagged | Not checked |', '|---|---|---|---|');
    for (const set of ['tune', 'holdout'] as const) {
      const mine = answers.filter((a) => a.testCase.set === set);
      if (mine.length === 0) continue;
      const bad = mine.filter((a) => a.testCase.expect);
      const good = mine.filter((a) => !a.testCase.expect);
      const found = bad.filter((a) => a.notes?.some((n) => isExpected(n, a.testCase.expect))).length;
      const wrong = good.filter((a) => a.notes && a.notes.length > 0).length;
      lines.push(
        `| ${set} | ${found}/${bad.length} (${pct(found, bad.length)}) | ${wrong}/${good.length} (${pct(wrong, good.length)}) | ${mine.filter((a) => !a.notes).length} |`,
      );
    }
    lines.push('', '## Missed, wrong or extra', '');
    for (const { testCase, notes, raw, error } of answers) {
      const missed = testCase.expect && !notes?.some((n) => isExpected(n, testCase.expect));
      const extra = (notes ?? []).filter((n) => !isExpected(n, testCase.expect));
      if (!missed && extra.length === 0) continue;
      lines.push(`- ${testCase.id}${missed ? ` MISSED${error ? ` (${error})` : ''}` : ''}`);
      for (const n of extra) lines.push(`  - extra ${place(n)}: ${n.message}`);
      if (!missed) continue;
      for (const n of (raw as { notes?: RawNote[] } | undefined)?.notes ?? []) {
        lines.push(`  - held back (${n.sure ? 'sure' : 'not sure'}, ${n.spoils ? 'spoils' : 'minor'}) ${place(n)}: ${n.message} | ${n.fine_because}`);
      }
    }
  }
  const each = cost / Math.max(1, times.length);
  lines.push('', `${times.length} calls, $${cost.toFixed(4)} ($${each.toFixed(5)} each), p50 ${percentile(times, 50)} ms, p95 ${percentile(times, 95)} ms`);
  console.log(lines.join('\n'));
}
