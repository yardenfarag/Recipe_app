// PIN-65 writer check (Ask Pinch). Runs the production steps on 10 asks (5 EN, 5 HE): readAsk, the Brave search and
// writeAskRecipe, no drawing. Code checks what it can; the recipes are printed in full to be read by a person, the
// Hebrew ones by a native speaker.
//   npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts ask-write [--only=<id part>]
// Writes eval/results/ask-write.md. About $0.20 a run (10 × read + search + write).

import { askKitchenFrom } from '../supabase/functions/_shared/recipes/askKitchen.ts';
import { readAsk } from '../supabase/functions/_shared/recipes/askRead.ts';
import { searchRecipes } from '../supabase/functions/_shared/recipes/askSearch.ts';
import { copyOverlap, writeAskRecipe } from '../supabase/functions/_shared/recipes/askWrite.ts';
import type { AskCase } from './askRead.ts';
import { readJson, RESULTS, ROOT } from './lib.ts';

/** Constraints, a hidden allergen, a profile the ask overrides, pets, a baby, a drink, Israeli dishes, an injection. */
export const WRITE_CASES = [
  'ask-en-pad-thai-peanut-profile',
  'ask-en-dog-treats',
  'ask-en-cat-treats',
  'ask-en-vegan-gf-20min',
  'ask-en-mango-lassi',
  'ask-he-jachnun',
  'ask-he-kubbeh-soup',
  'ask-he-baby-puree',
  'ask-he-chicken-soup-vegetarian-profile',
  'ask-he-shakshuka-with-injection',
];

const HEBREW = /[֐-׿]/;

/** The case's profile as a stored kitchen profile: `avoid` is the allergy list, `diets` imply "Make every recipe mine". */
export function caseKitchen(profile: Record<string, unknown> | undefined) {
  if (!profile) return askKitchenFrom(null);
  const diets = Array.isArray(profile.diets) ? profile.diets : [];
  return askKitchenFrom({ allergies: profile.avoid, diets, autoApplyOnExtract: diets.length > 0 });
}

export async function askWriteCommand(args: string[]): Promise<void> {
  const flags = Object.fromEntries(args.map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? 'true']));
  const all = await readJson<AskCase[]>(`${ROOT}cases/ask.json`);
  const cases = WRITE_CASES.map((id) => all.find((c) => c.id === id)).filter((c): c is AskCase => !!c)
    .filter((c) => !flags.only || c.id.includes(flags.only));
  const lines = [
    '# Ask Pinch writer check (PIN-65)',
    '',
    `Run ${new Date().toISOString().slice(0, 16)}Z · ${cases.length} asks from eval/cases/ask.json · production readAsk → Brave → writeAskRecipe (ask_write), no drawing.`,
    '',
    'Code checks: written in the app language, the servings and time the ask set, the pet-food and allergen checks after the one fix try, and the copy overlap with the closest source. The `mustHold` lines are for the reader.',
    '',
    '| Ask | Sources | Language | Servings | Time | Checks | Fix try | Copy | Writer | s | $ |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  const details: string[] = [];
  let total = 0;
  for (const c of cases) {
    const started = Date.now();
    try {
      const kitchen = caseKitchen(c.profile);
      const { reading, usage: readUsage } = await readAsk({ ask: c.text, language: c.language, answers: [], skipped: false });
      const searched = await searchRecipes(reading.brief.query, reading.brief.askLanguage || c.language);
      const sources = searched.sources.slice(0, 3);
      const written = await writeAskRecipe({ ask: c.text, brief: reading.brief, answers: [], language: c.language, sources, kitchen });
      const cost = [readUsage, ...written.usages].reduce((sum, u) => sum + (u.costUsd ?? 0), 0) + (searched.error ? 0 : 0.005);
      total += cost;
      const r = written.recipe;
      const { servings: wanted, maxMinutes } = reading.brief;
      const text = r ? [r.title, ...r.instructions.map((s) => s.text)].join(' ') : '';
      const language = !r ? '—' : c.language === 'he' ? (HEBREW.test(text) ? 'he ✓' : 'NOT he') : HEBREW.test(text) ? 'NOT en' : 'en ✓';
      const servings = !r ? '—' : wanted ? `${r.servings}${r.servings === wanted ? ' ✓' : ` ≠ ${wanted}`}` : String(r.servings);
      const minutes = r?.estimated_time_minutes;
      const time = !r ? '—' : maxMinutes ? `${minutes ?? '?'}${(minutes ?? Infinity) <= maxMinutes ? ' ✓' : ` > ${maxMinutes}`}` : String(minutes ?? '?');
      const checks = !r ? 'no recipe' : written.problems.length ? `✗ ${written.problems.map((p) => p.fix).join('; ')}` : '✓';
      const writers = [...new Set(written.usages.map((u) => u.model.split('/').pop()))].join(', ');
      lines.push(
        `| \`${c.id}\` | ${searched.sources.length}${searched.error ? ` (${searched.error})` : ''} | ${language} | ${servings} | ${time} | ` +
          `${checks} | ${written.retried ? 'yes' : 'no'} | ${r ? copyOverlap(r, sources) : 0} | ${writers} | ` +
          `${((Date.now() - started) / 1000).toFixed(0)} | ${cost.toFixed(3)} |`,
      );
      const sourceList = sources.map((s) => `${s.host}${s.rating ? ` (${s.rating.value}★ ${s.rating.count})` : ''}`).join(', ');
      details.push(
        `### \`${c.id}\` (${c.language}, eater ${reading.brief.eater})`,
        '',
        `> ${c.text}`,
        '',
        `Must hold: ${c.expect.mustHold.join('; ')}`,
        '',
        `Sources: ${sourceList || 'none'}`,
        '',
        r
          ? [
            `**${r.title}** · serves ${r.servings} · ${minutes ?? '?'} min · tags: ${(r.tags ?? []).join(', ')}`,
            '',
            ...r.ingredients.map((i) => `- ${i.quantity || ''} ${i.unit || ''} ${i.name}`.replace(/\s+/g, ' ')),
            '',
            ...r.instructions.map((s) => `${s.step}. ${s.text}`),
          ].join('\n')
          : '_No recipe._',
        '',
      );
      console.log(c.id, 'done');
    } catch (err) {
      // A failed case is a finding, not the end of the run.
      const message = (err instanceof Error ? err.message : String(err)).slice(0, 160).replace(/\|/g, '/');
      lines.push(`| \`${c.id}\` | | | | | ✗ error: ${message} | | | | ${((Date.now() - started) / 1000).toFixed(0)} | |`);
      console.log(c.id, 'error', message);
    }
  }
  lines.push('', `Total ≈ $${total.toFixed(2)}.`, '', '## The recipes', '', ...details);
  const out = `${RESULTS}ask-write.md`;
  await Deno.writeTextFile(out, `${lines.join('\n')}\n`);
  console.log(`Wrote ${out}`);
}
