/**
 * The `ingredient_parts` task: a recipe that lists an ingredient twice but has no headings ("olive oil", then "olive
 * oil" again) gets the headings a cookbook would give it, worked out from its own rows and steps. The rows and their
 * amounts never change; they only get a `part`, and each part's rows are put together.
 *
 * extract-recipe runs it on a new import, fill-ingredient-parts on recipes saved before headings existed. A recipe that
 * really is one thing (salt added twice to one pot) gets none, and the apps then list its repeat under the first.
 */

import { generateLlmJson } from '../../llm/llmClient.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import { cleanPart } from '../ingredientAmounts.ts';
import { APP_LANGUAGES, type AppLanguage } from '../translationTargets.ts';

export interface PartsSource {
  title: string;
  ingredients: unknown;
  instructions: unknown;
}

export interface WorkedOutParts {
  /** The rows' old places (0-based) in their new order. */
  order: number[];
  /** The heading of each row, in the new order and the recipe's own language. */
  parts: string[];
  /** The same in the app languages, when asked for. */
  translations: Partial<Record<AppLanguage, string[]>>;
}

const LANGUAGE_NAMES: Record<AppLanguage, string> = { en: 'English', he: 'Hebrew', ar: 'Arabic', ru: 'Russian', es: 'Spanish' };
const MAX_PARTS = 6;

const PARTS_PROMPT = `You group a recipe's ingredient rows under the parts of the dish they are for, the way a cookbook does ("For the chicken", "For the glaze"). The recipe's rows and amounts stay as they are.

Rules:
- Work out the parts from the ingredient names, their order (sources list one part after another) and the steps. Between 2 and 5 parts.
- Every ingredient row goes in exactly one part: the one whose step uses that row's amount. A row no step makes clear goes with the rows listed next to it.
- heading: short, in the recipe's own language, the way a cookbook writes it: "For the glaze", "לציפוי". Name what the rows make ("For the chicken"). What goes on at the end is "To serve" or "For the topping", and a small last part can be named by its use ("For brushing"), in the recipe's language. Never a step number, "Other", "Main", "Ingredients" or the recipe's title.
- Put the parts in the order their first rows are listed, and what goes on at the end last.
- Return an empty list of parts when the recipe is really one thing: the same ingredient is added twice to one pot or dough, or divided within one part. One unclear row is no reason for an empty list. Never invent a part to explain a repeat.
- Return ONLY data matching the schema.`;

const TRANSLATIONS_RULE = `\n- ${APP_LANGUAGES.map((code) => `heading_${code}`).join(', ')}: the same heading in ${
  APP_LANGUAGES.map((code) => LANGUAGE_NAMES[code]).join(', ')
}, the way a cookbook in that language writes it.`;

function partsSchema(translate: boolean): Record<string, unknown> {
  const headings = ['heading', ...(translate ? APP_LANGUAGES.map((code) => `heading_${code}`) : [])];
  return {
    type: 'object',
    properties: {
      parts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            ...Object.fromEntries(headings.map((key) => [key, { type: 'string' }])),
            rows: { type: 'array', items: { type: 'integer' } },
          },
          required: [...headings, 'rows'],
        },
      },
    },
    required: ['parts'],
  };
}

type Row = { name?: unknown; quantity?: unknown; unit?: unknown; part?: unknown };

const rowsOf = (ingredients: unknown): Row[] =>
  (Array.isArray(ingredients) ? ingredients : []).map((row) => (row && typeof row === 'object' ? row as Row : {}));

const nameOf = (row: Row) => (typeof row.name === 'string' ? row.name.trim() : '');

/** "olive oil, divided" and "Olive oil (for frying)" are both olive oil, as in shared/lib/ingredientParts.ts. */
function ingredientKey(row: Row): string {
  const key = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
  return key(nameOf(row).split(/[,،(]/)[0]) || key(nameOf(row));
}

/** A plain list that names the same ingredient in more than one row. Mirrored by ingredients_need_parts in SQL. */
export function needsParts(ingredients: unknown): boolean {
  const rows = rowsOf(ingredients);
  if (rows.some((row) => cleanPart(row.part))) return false;
  const keys = rows.map(ingredientKey).filter(Boolean);
  return new Set(keys).size < keys.length;
}

export function buildPartsUserText(recipe: PartsSource): string {
  const line = (row: Row) => [Number(row.quantity) > 0 ? row.quantity : '', row.unit ?? '', nameOf(row)].join(' ').replace(/\s+/g, ' ').trim();
  const steps = (Array.isArray(recipe.instructions) ? recipe.instructions : []) as { text?: unknown }[];
  return [
    `Title: ${recipe.title}`,
    'Ingredients:',
    ...rowsOf(recipe.ingredients).map((row, i) => `${i + 1}. ${line(row)}`),
    'Steps:',
    ...steps.map((step, i) => `${i + 1}. ${typeof step?.text === 'string' ? step.text : ''}`),
  ].join('\n');
}

/**
 * The model's answer as an order and a heading per row, or null when it gave none or one we can't trust. Every row
 * stays: one named twice keeps its first part, and one left out goes with the row before it.
 */
export function readParts(answer: unknown, rowCount: number, translate: boolean): WorkedOutParts | null {
  const list = (answer as { parts?: unknown } | null)?.parts;
  if (!Array.isArray(list)) return null;

  type Part = { heading: string; translations: Partial<Record<AppLanguage, string>>; rows: number[] };
  const parts: Part[] = [];
  const partOf = new Map<number, Part>();
  for (const item of list as Record<string, unknown>[]) {
    const heading = cleanPart(item?.heading);
    if (!heading || !Array.isArray(item.rows)) return null;
    let part = parts.find((p) => p.heading.toLowerCase() === heading.toLowerCase());
    if (!part) {
      part = { heading, translations: {}, rows: [] };
      for (const code of translate ? APP_LANGUAGES : []) {
        const translated = cleanPart(item[`heading_${code}`]);
        if (translated) part.translations[code] = translated;
      }
      parts.push(part);
    }
    for (const row of item.rows) {
      const index = Number(row) - 1;
      if (Number.isInteger(index) && index >= 0 && index < rowCount && !partOf.has(index)) partOf.set(index, part);
    }
  }

  const left = rowCount - partOf.size;
  if (left > Math.max(1, rowCount * 0.1)) return null;
  for (let index = 0; index < rowCount; index++) {
    const part = partOf.get(index) ?? partOf.get(index - 1) ?? parts[0];
    partOf.set(index, part);
    part?.rows.push(index);
  }
  const used = parts.filter((part) => part.rows.length > 0);
  if (used.length < 2 || used.length > MAX_PARTS) return null;

  const perRow = <T>(of: (part: Part) => T) => used.flatMap((part) => part.rows.map(() => of(part)));
  const translations: WorkedOutParts['translations'] = {};
  for (const code of translate ? APP_LANGUAGES : []) {
    // A language with a heading missing shows the recipe's own headings instead of half of them.
    if (used.every((part) => part.translations[code])) translations[code] = perRow((part) => part.translations[code]!);
  }
  return { order: used.flatMap((part) => part.rows), parts: perRow((part) => part.heading), translations };
}

/** The rows in their new order, each with its heading. */
export function withParts<T extends object>(ingredients: T[], worked: Pick<WorkedOutParts, 'order' | 'parts'>): (T & { part: string })[] {
  return worked.order.map((index, i) => ({ ...ingredients[index], part: worked.parts[i] }));
}

/** Throws when the call fails. `parts` is null when the recipe needs no headings. */
export async function workOutParts(
  recipe: PartsSource,
  options: { translate?: boolean; timeoutMs?: number } = {},
): Promise<{ parts: WorkedOutParts | null; usage: LlmUsageSnapshot | null }> {
  if (!needsParts(recipe.ingredients)) return { parts: null, usage: null };
  const translate = options.translate === true;
  const { data, usage } = await generateLlmJson<unknown>({
    kind: 'ingredient_parts',
    systemPrompt: translate ? PARTS_PROMPT.replace('\n- Return ONLY', `${TRANSLATIONS_RULE}\n- Return ONLY`) : PARTS_PROMPT,
    parts: [{ text: buildPartsUserText(recipe) }],
    responseSchema: partsSchema(translate),
    timeoutMs: options.timeoutMs ?? 25_000,
    maxOutputTokens: 3_000,
    context: 'workOutParts.ts: workOutParts',
  });
  return { parts: readParts(data, rowsOf(recipe.ingredients).length, translate), usage };
}
