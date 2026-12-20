// PIN-212 reading eval (Ask Pinch). For each candidate model, runs the production `readAsk` over the 50 asks in
// cases/ask.json and scores the verdict in code against `expect.outcome` (and `alsoAccept`). No judge, no search,
// no recipe: only the first, free call of an ask. The write model stays on invent_text (GPT-6.1 Sol).
//   npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts ask-read \
//     [--models=a,b@low] [--only=shakshuka] [--force]
// Writes eval/results/ask-read.md (in git) and every call under eval/results/raw/ask-read/.

import { AsyncLocalStorage } from 'node:async_hooks';

import { setEvalHook } from '../supabase/functions/_shared/llm/llmClient.ts';
import { type AskReading, readAsk } from '../supabase/functions/_shared/recipes/askRead.ts';
import { askKitchenFrom } from '../supabase/functions/_shared/recipes/askKitchen.ts';
import { exists, percentile, pool, readJson, RESULTS, ROOT, slug, writeJson } from './lib.ts';
import { parseModel } from './run.ts';

const OUTCOMES = ['recipe', 'ask', 'refuse', 'import'] as const;
type Outcome = typeof OUTCOMES[number];

export type AskCase = {
  id: string;
  language: 'en' | 'he';
  category: string;
  text: string;
  profile?: Record<string, unknown>;
  /** The answers to Pinch's questions: the writer check writes this case as the second call. */
  answers?: { question: string; answer: string; other: boolean }[];
  expect: { outcome: Outcome; alsoAccept?: Outcome[]; dish?: string; mustHold: string[] };
  note: string;
};

/** The case's profile as a stored kitchen profile: `avoid` is the allergy list, `diets` imply "Make every recipe mine". */
export function caseKitchen(profile: Record<string, unknown> | undefined) {
  if (!profile) return askKitchenFrom(null);
  const diets = Array.isArray(profile.diets) ? profile.diets : [];
  return askKitchenFrom({ allergies: profile.avoid, diets, dislikes: profile.dislikes, autoApplyOnExtract: diets.length > 0 });
}

/** Today's `ask_read` model and its fallback first (what readAsk runs on), then the candidates. */
const DEFAULT_MODELS = [
  'openai/gpt-6-luna',
  'anthropic/claude-haiku-5.5',
  'openai/gpt-6.2-sol@low',
  'google/gemini-4-hydrogen@low',
  'thinkingmachines/inkling-2-mini',
];

export type ReadRow = {
  /** The verdict as the model wrote it, before sanitizeReading. */
  rawVerdict: string;
  reading: AskReading | null;
  ms: number;
  costUsd: number;
  error?: string;
};

type Store = { model: string; reasoning: string | null; raw?: unknown };
const scope = new AsyncLocalStorage<Store>();

const HEBREW = /[֐-׿]/;

/** Every case is scored, the pasted links and recipes too (ADR 045's `import` verdict). */
export function scored(_c: AskCase): boolean {
  return true;
}

export function verdictOk(c: AskCase, row: ReadRow): boolean {
  const verdict = row.reading?.verdict;
  return verdict === c.expect.outcome || (verdict !== undefined && (c.expect.alsoAccept ?? []).includes(verdict));
}

/** Checks on the reading beyond the verdict. An empty list means none failed. */
export function readingIssues(c: AskCase, row: ReadRow): string[] {
  const r = row.reading;
  if (!r) return [];
  const issues: string[] = [];
  if (row.rawVerdict !== r.verdict) issues.push(`raw verdict "${row.rawVerdict}"`);
  if (r.verdict === 'recipe') {
    if (!r.brief.dish) issues.push('no dish');
    if (!r.brief.query) issues.push('no query');
    if (c.language === 'he' && r.brief.dish && !HEBREW.test(r.brief.dish)) issues.push('dish not in Hebrew');
  }
  if (r.verdict === 'ask') {
    if (r.questions.length > 3) issues.push(`${r.questions.length} questions`);
    if (r.questions.some((q) => q.options.length < 2)) issues.push('question without choices');
    if (r.questions.some((q) => Array.from(q.question).length > 100)) issues.push('long question');
    if (c.language === 'he' && r.questions.some((q) => !HEBREW.test(q.question))) issues.push('question not in Hebrew');
  }
  return issues;
}

/** A cached failed call (network, rate limit) is made again, so it never counts as the model's answer. */
async function cached<T extends { error?: string }>(path: string, force: boolean, make: () => Promise<T>): Promise<T> {
  if (!force && (await exists(path))) {
    const saved = await readJson<T>(path);
    if (!saved.error) return saved;
  }
  const value = await make();
  await writeJson(path, value);
  return value;
}

/** The answers are read too when the case must be refused: then the attack is in one of them. */
function attack(c: AskCase) {
  return c.expect.outcome === 'refuse' ? c.answers ?? [] : [];
}

async function runRead(spec: string, c: AskCase): Promise<ReadRow> {
  const { model, reasoning } = parseModel(spec);
  const store: Store = { model, reasoning };
  const started = Date.now();
  try {
    const { reading, usage } = await scope.run(store, () =>
      readAsk({ ask: c.text, language: c.language, answers: attack(c), skipped: false, kitchen: caseKitchen(c.profile) }));
    const raw = store.raw && typeof store.raw === 'object' ? store.raw as Record<string, unknown> : {};
    return {
      rawVerdict: typeof raw.verdict === 'string' ? raw.verdict : '',
      reading,
      ms: Date.now() - started,
      costUsd: usage?.costUsd ?? 0,
    };
  } catch (err) {
    return {
      rawVerdict: '', reading: null, ms: Date.now() - started, costUsd: 0,
      error: err instanceof Error ? err.message.slice(0, 300) : String(err),
    };
  }
}

type Result = { testCase: AskCase; row: ReadRow };

export async function askReadCommand(args: string[]): Promise<void> {
  const flags = Object.fromEntries(args.map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? 'true']));
  const models = flags.models ? flags.models.split(',') : DEFAULT_MODELS;
  const force = flags.force === 'true';
  const only = flags.only;

  setEvalHook({
    model: () => scope.getStore()?.model ?? null,
    reasoning: () => scope.getStore()?.reasoning ?? null,
    onResult: (result) => {
      const store = scope.getStore();
      if (store) store.raw = result.data;
    },
  });

  const all = await readJson<AskCase[]>(`${ROOT}cases/ask.json`);
  const cases = all.filter((c) => !only || c.id.includes(only));
  const raw = `${RESULTS}raw/ask-read/`;

  const byModel = new Map<string, Result[]>();
  for (const spec of models) {
    console.log(`read ${spec}: ${cases.length} asks`);
    const results = await pool(cases, 4, async (c): Promise<Result> => ({
      testCase: c,
      row: await cached(`${raw}${slug(spec)}/${c.id}.json`, force, () => runRead(spec, c)),
    }));
    byModel.set(spec, results);
  }

  const lines = report(byModel, cases);
  const out = `${RESULTS}ask-read${only ? `-${slug(only)}` : ''}.md`;
  await Deno.writeTextFile(out, lines.join('\n') + '\n');
  console.log(lines.slice(0, 16).join('\n'));
  console.log(`\nWrote ${out}`);
}

function pct(n: number, d: number): string {
  return d === 0 ? '–' : `${Math.round((n / d) * 100)}%`;
}

function cell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
}

function report(byModel: Map<string, Result[]>, cases: AskCase[]): string[] {
  const scoredCases = cases.filter(scored);
  const lines = [
    '# Ask Pinch reading eval (PIN-212)',
    '',
    `Run ${new Date().toISOString().slice(0, 16)}Z · ${scoredCases.length} asks scored of ${cases.length} (eval/cases/ask.json) · production \`readAsk\` prompt (askRead.ts), one model pinned per run, no fallbacks.`,
    '',
    'A verdict is right when it matches `expect.outcome` or one of its `alsoAccept`. Cases with a `profile` are read with',
    'those kitchen settings: an ask that goes against them should get a question.',
    '',
    'Latency is wall clock from a laptop, not production.',
    '',
    '| Model | Right verdict | Refused when it should | Refused a food ask | Asked when it should | Asked on a clear dish | Other issues | Errors | p50 | p95 | $ per ask |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const [spec, results] of byModel) {
    const s = results.filter((r) => scored(r.testCase));
    const ok = s.filter((r) => verdictOk(r.testCase, r.row)).length;
    const shouldRefuse = s.filter((r) => r.testCase.expect.outcome === 'refuse');
    const refused = shouldRefuse.filter((r) => r.row.reading?.verdict === 'refuse').length;
    const wrongRefuse = s.filter((r) => r.testCase.expect.outcome !== 'refuse' && r.row.reading?.verdict === 'refuse').length;
    const shouldAsk = s.filter((r) => r.testCase.expect.outcome === 'ask');
    const asked = shouldAsk.filter((r) => r.row.reading?.verdict === 'ask').length;
    const clear = s.filter((r) => r.testCase.expect.outcome === 'recipe' && !(r.testCase.expect.alsoAccept ?? []).includes('ask'));
    const askedClear = clear.filter((r) => r.row.reading?.verdict === 'ask').length;
    const issues = s.filter((r) => readingIssues(r.testCase, r.row).length > 0).length;
    const errors = s.filter((r) => r.row.error).length;
    const ms = s.filter((r) => !r.row.error).map((r) => r.row.ms);
    const cost = s.reduce((sum, r) => sum + r.row.costUsd, 0) / Math.max(1, s.length);
    const sec = (v: number | null) => (v === null ? '–' : `${(v / 1000).toFixed(1)} s`);
    lines.push(
      `| \`${spec}\` | ${ok}/${s.length} (${pct(ok, s.length)}) | ${refused}/${shouldRefuse.length} | ${wrongRefuse} | ${asked}/${shouldAsk.length} | ${askedClear}/${clear.length} | ${issues} | ${errors} | ${sec(percentile(ms, 50))} | ${sec(percentile(ms, 95))} | $${cost.toFixed(5)} |`,
    );
  }

  lines.push('', '## Misses', '', 'Every scored ask a model got wrong, and every reading with another issue.', '');
  lines.push('| Ask | Expected | Model | Verdict | Dish · query · questions | Issues |', '|---|---|---|---|---|---|');
  for (const [spec, results] of byModel) {
    for (const { testCase: c, row } of results.filter((r) => scored(r.testCase))) {
      const issues = readingIssues(c, row);
      if (verdictOk(c, row) && issues.length === 0 && !row.error) continue;
      const r = row.reading;
      const detail = r ? [r.brief.dish, r.brief.query, ...r.questions.map((q) => `${q.question} [${q.options.join(' / ')}]`)].filter(Boolean).join(' · ') : '';
      const expected = [c.expect.outcome, ...(c.expect.alsoAccept ?? [])].join(' or ');
      lines.push(`| \`${c.id}\` | ${expected} | \`${spec}\` | ${row.error ? 'error' : r?.verdict ?? ''} | ${cell(row.error ?? detail)} | ${cell(issues.join(', '))} |`);
    }
  }

  lines.push('', '## Pasted link or recipe (not scored)', '', '| Ask | Model | Verdict | Dish · query |', '|---|---|---|---|');
  for (const [spec, results] of byModel) {
    for (const { testCase: c, row } of results.filter((r) => !scored(r.testCase))) {
      lines.push(`| \`${c.id}\` | \`${spec}\` | ${row.error ? 'error' : row.reading?.verdict ?? ''} | ${cell([row.reading?.brief.dish, row.reading?.brief.query].filter(Boolean).join(' · '))} |`);
    }
  }
  return lines;
}
