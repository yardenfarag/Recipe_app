/**
 * The `recipe_check` task (PIN-231): does this recipe make sense? A model reads the finished recipe the way an
 * experienced cook would before starting, and names what would spoil the dish: an ingredient the steps need and the
 * list lacks, an oven with no temperature, five times too much salt.
 *
 * A wrong note is worse than a missed one, so the model argues against each note before it says it is sure, and only
 * the sure ones that would spoil the dish or make someone ill are kept, at most MAX_NOTES.
 *
 * It never throws. A failure gives `notes: null`, "not checked"; `[]` means checked, and nothing to say.
 */

import { generateLlmJson } from '../../llm/llmClient.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import { APP_LANGUAGES, type AppLanguage } from '../translationTargets.ts';

export const CHECK_KINDS = [
  'missing_ingredient',
  'unused_ingredient',
  'amount_conflict',
  'amount',
  'missing_heat',
  'heat_time',
  'undercooked',
  'missing_steps',
] as const;

export type CheckKind = (typeof CHECK_KINDS)[number];

export interface CheckNote {
  kind: CheckKind;
  /** The ingredient row and the step it is about, 1-based; null when it is about neither. */
  row: number | null;
  step: number | null;
  /** In the recipe's own language: shown when there is no translation. */
  message: string;
  /** In the app languages: the cook reads it in the app's language, whatever the recipe is in. */
  translations: Partial<Record<AppLanguage, string>>;
}

export interface CheckSource {
  title: string;
  servings?: unknown;
  ingredients: unknown;
  instructions: unknown;
}

export type CheckResult = { notes: CheckNote[] | null; usages: LlmUsageSnapshot[]; raw?: unknown; error?: string };

/** More than this and people stop reading them. */
export const MAX_NOTES = 3;

const LANGUAGE_NAMES: Record<AppLanguage, string> = { en: 'English', he: 'Hebrew', ar: 'Arabic', ru: 'Russian', es: 'Spanish' };

export const CHECK_SYSTEM_PROMPT = `You are an experienced cook reading a recipe someone is about to make. Say only what would make the dish fail or make someone ill, and only when you are sure. Most recipes are fine: an empty list is the normal answer. A wrong warning is worse than a missed one.

What to look for (kind):
- missing_ingredient: a step uses an ingredient the dish depends on, and the list doesn't have it in any form.
- unused_ingredient: an ingredient that matters to the dish (not a garnish or a seasoning) is in the list, and no step says when to use it, not even "mix everything" or "make the sauce".
- amount_conflict: the list and a step give clearly different amounts of the same thing.
- amount: an amount is far from what any version of this dish uses, by about three times or more, so that the dish would be inedible or would not set, rise or hold together. Work out the ratio to the flour, meat or liquid first.
- missing_heat: something is baked or roasted in an oven or air fryer, and the recipe gives no temperature anywhere, not even "medium" or "hot".
- heat_time: a temperature or time that can't give the described result, such as a burnt or a raw one. Work out °C and °F first; a number with no unit is whichever makes sense.
- undercooked: raw poultry, pork or minced meat that would clearly still be raw when served.
- missing_steps: the steps stop before the dish is finished, or a main part is never made or cooked.

What is NOT a problem, so leave it out:
- Amount 0 or no amount. Many recipes from videos give none.
- The number of servings. It is often a guess, and 1 usually means unknown. Judge salt and spices against the food they season, never against the servings.
- Salt that isn't all eaten: brines, cures, salt crusts, pickles, pasta or boiling water, salting vegetables to draw out water.
- Water, oil for the pan, salt, pepper, ice, flour for dusting, garnishes and optional things that aren't in the list.
- An ingredient under another name, a part of one ("egg whites", "juice of the lemon"), a mix named by its result ("the dough", "the dry ingredients", "the seasoning"), or a ready-made or leftover component.
- An ingredient used in parts, over several steps or "divided". A range that includes the listed amount.
- Dishes that are meant to be so: raw fish in ceviche or sushi, runny eggs, rare beef, raw eggs in mousse or mayonnaise, long cooking at low heat, meringue dried for hours, dough resting for days, one very strong spice or a lot of garlic where the cuisine does that.
- Cooked by a sign instead of a time ("until golden", "until cooked through"). Short, loosely written steps. Oven temperature that differs a little from what you would use.
- Taste, healthiness, cost, order of steps, missing preheating, unclear wording, tips.

For every note:
- row: the number of the ingredient row it is about, or 0. step: the number of the step, or 0.
- fine_because: first argue against yourself, in English, in one sentence: the best reason an experienced cook would say the recipe is right as written.
- sure: true only when that reason clearly doesn't hold, and you would stop a friend who is about to cook this.
- spoils: true when following the recipe as written would ruin the dish or make someone ill; false when a cook would work it out or barely notice.
- message: one short sentence to the cook, in the recipe's own language, plain and kind. Name the amount, time or ingredient. Say what looks off, not that the recipe is wrong, and don't give a fix: "2 tablespoons of salt looks like a lot for 500 g of beef." "The steps use butter, but it isn't in the ingredients." "The recipe doesn't say how hot the oven should be."
- ${APP_LANGUAGES.join(', ')}: the same sentence in ${
  APP_LANGUAGES.map((code) => LANGUAGE_NAMES[code]).join(', ')
}, the way a friend who cooks would say it in that language: the same numbers, just as careful, and no fix. In Hebrew, speak to the cook in the plural.

Return ONLY data matching the schema.`;

/** Flat items with every key required; nested objects get dropped by the model (see DIETS_SCHEMA). */
export const CHECK_SCHEMA = {
  type: 'object',
  properties: {
    notes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: [...CHECK_KINDS] },
          row: { type: 'integer' },
          step: { type: 'integer' },
          fine_because: { type: 'string' },
          sure: { type: 'boolean' },
          spoils: { type: 'boolean' },
          message: { type: 'string' },
          ...Object.fromEntries(APP_LANGUAGES.map((code) => [code, { type: 'string' }])),
        },
        required: ['kind', 'row', 'step', 'fine_because', 'sure', 'spoils', 'message', ...APP_LANGUAGES],
      },
    },
  },
  required: ['notes'],
};

type Row = { name?: unknown; quantity?: unknown; unit?: unknown; part?: unknown };

const list = (value: unknown): Record<string, unknown>[] =>
  (Array.isArray(value) ? value : []).map((item) => (item && typeof item === 'object' ? item as Record<string, unknown> : {}));

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** A message without the scraps of JSON or HTML the fallback model sometimes leaves after it. Empty when little is left. */
function cleanMessage(value: unknown): string {
  const message = text(value).split(/["'”]?\s*[{}[\]<>]/)[0].trim().slice(0, 240);
  return message.length >= 10 ? message : '';
}

export function buildCheckUserText(recipe: CheckSource): string {
  const line = (row: Row) =>
    [Number(row.quantity) > 0 ? Math.round(Number(row.quantity) * 100) / 100 : '', text(row.unit), text(row.name), text(row.part) && `[${text(row.part)}]`]
      .filter(Boolean).join(' ');
  const servings = Number(recipe.servings);
  return [
    `Title: ${recipe.title}`,
    ...(servings > 1 ? [`Servings (may be a guess): ${servings}`] : []),
    'Ingredients:',
    ...list(recipe.ingredients).map((row, i) => `${i + 1}. ${line(row)}`),
    'Steps:',
    ...list(recipe.instructions).map((step, i) => `${i + 1}. ${text(step.text)}`),
  ].join('\n');
}

/** The notes worth showing, or null when the answer isn't one. */
export function readNotes(answer: unknown, rowCount: number, stepCount: number): CheckNote[] | null {
  const items = (answer as { notes?: unknown } | null)?.notes;
  if (!Array.isArray(items)) return null;
  const place = (value: unknown, count: number) => (Number.isInteger(value) && Number(value) >= 1 && Number(value) <= count ? Number(value) : null);
  const notes: CheckNote[] = [];
  for (const item of list(items)) {
    const kind = CHECK_KINDS.find((key) => key === item.kind);
    const message = cleanMessage(item.message);
    if (!kind || !message || item.sure !== true || item.spoils !== true) continue;
    const translations: CheckNote['translations'] = {};
    for (const code of APP_LANGUAGES) {
      const translated = cleanMessage(item[code]);
      if (translated) translations[code] = translated;
    }
    notes.push({ kind, row: place(item.row, rowCount), step: place(item.step, stepCount), message, translations });
  }
  return notes.slice(0, MAX_NOTES);
}

/** Something to check: a real ingredient list and at least one step. */
export function worthChecking(recipe: CheckSource): boolean {
  return list(recipe.ingredients).filter((row) => text(row.name)).length >= 2 && list(recipe.instructions).some((step) => text(step.text));
}

export async function checkRecipeMakesSense(recipe: CheckSource, options: { timeoutMs?: number } = {}): Promise<CheckResult> {
  if (!worthChecking(recipe)) return { notes: null, usages: [] };
  try {
    const { data, usage } = await generateLlmJson<unknown>({
      kind: 'recipe_check',
      systemPrompt: CHECK_SYSTEM_PROMPT,
      parts: [{ text: buildCheckUserText(recipe) }],
      responseSchema: CHECK_SCHEMA,
      timeoutMs: options.timeoutMs ?? 40_000,
      maxOutputTokens: 4_000,
      context: 'recipeCheck.ts: checkRecipeMakesSense',
    });
    const notes = readNotes(data, list(recipe.ingredients).length, list(recipe.instructions).length);
    return notes === null ? { notes, usages: [usage], raw: data, error: 'check_incomplete' } : { notes, usages: [usage], raw: data };
  } catch (error) {
    console.warn('[recipe-check] failed; leaving the recipe unchecked', error);
    return { notes: null, usages: [], error: error instanceof Error ? error.message.slice(0, 200) : 'check_failed' };
  }
}
