// Dual grams/spoons amounts extracted with each ingredient so the app toggle
// does not have to guess densities (cups of flour → grams, not milliliters).

import { canonicalUnitKey, isCountUnit, isKnownCulinaryUnit } from './culinaryUnits.ts';
import { sanitizeLlmText } from '../llm/llmClient.ts';
import { RECIPE_LIMITS, truncateChars } from './recipeLimits.ts';

export const INGREDIENT_AMOUNT_SCHEMA = {
  type: 'object',
  properties: {
    quantity: { type: 'number' },
    unit: { type: 'string' },
  },
  required: ['quantity', 'unit'],
};

export const DUAL_INGREDIENT_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    quantity: { type: 'number' },
    unit: { type: 'string' },
    metric: {
      ...INGREDIENT_AMOUNT_SCHEMA,
      description:
        'g/kg for solids; ml/liter for true liquids only. Never ml for flour, sugar, butter, cheese, meat, chocolate, or spices.',
    },
    spoons: {
      ...INGREDIENT_AMOUNT_SCHEMA,
      description:
        'cup/tbsp/tsp when that is a normal kitchen measure. Never oz, lb, or ml for solids. Copy counts/pinches as-is.',
    },
  },
  required: ['name', 'quantity', 'unit', 'metric', 'spoons'],
};

/** An ingredient as an import reads it: the amounts, and the part of the recipe it is listed under. */
export const EXTRACTED_INGREDIENT_SCHEMA = {
  ...DUAL_INGREDIENT_SCHEMA,
  properties: {
    part: {
      type: 'string',
      description: 'The heading this ingredient is listed under in the source ("For the dough", "Sauce"). "" when there is none.',
    },
    ...DUAL_INGREDIENT_SCHEMA.properties,
  },
  required: ['part', ...DUAL_INGREDIENT_SCHEMA.required],
};

export const PART_RULES = `- part: when the source splits its ingredients into groups with headings ("For the dough", "Sauce", "לציפוי"), set part on EVERY ingredient of a group to that heading, as written, in the source language, without the colon, numbers or emoji. Keep the groups and their ingredients in the source's order.
- An ingredient listed in two groups is two rows, each with its own part and amount. Never merge them or add their amounts up.
- A plain list has no parts: use "" for every ingredient. Never invent a group, and never use the recipe's title, "Ingredients" or a serving count as one.`;

export const MEASUREMENT_RULES = `- Every ingredient MUST include quantity+unit (as written) AND metric AND spoons when the source states an amount.
- If the source does not state an amount, set quantity to 0 and unit to "" (or "to taste" only when the source says to taste). Do not guess grams, cups, or spoons. Leave metric and spoons at quantity 0 as well — do not invent conversions for unknown amounts.
- quantity + unit: copy the source as written, in the source language. Do not convert this pair.
- A range is ONE row. For "2-3 onions" or "400–450 g flour", write one row with the LOWER number as quantity, metric and spoons, and keep the range as written in the step that uses it. Never write one row for each end of a range, and never an average.
- unit holds only the unit word. Never put a number or the rest of a range in it ("cloves", not "-3 cloves" or "2-3 cloves").
- metric and spoons units MUST be canonical English: g, kg, ml, liter, cup, tbsp, tsp, pinch, clove, slice, can, package, stick, or "" for countable pieces (eggs).
- metric — how a cook using a scale / measuring jug would measure this:
  - Solids, powders, pastes, butter, cheese, chocolate, meat, pasta, nuts, cocoa, spices, salt, baking powder/soda, honey, syrup → g or kg. NEVER milliliters.
  - True liquids only (water, milk, stock, broth, oil, vinegar, wine, juice, extracts, soy sauce) → ml or liter. NEVER grams unless the source already gave grams.
  - Typical cup/spoon densities when the source is volumetric: all-purpose flour 1 cup≈120 g; granulated sugar 1 cup≈200 g; packed brown sugar 1 cup≈220 g; butter 1 tbsp≈14 g / 1 cup≈227 g; cocoa 1 cup≈85 g; honey 1 tbsp≈21 g; salt 1 tsp≈6 g; baking powder/soda 1 tsp≈4–5 g; uncooked rice 1 cup≈185 g; oats 1 cup≈90 g; chopped onion 1 cup≈160 g.
  - Round grams to whole numbers (0.5 g allowed under 5 g). Round ml to whole numbers.
- spoons — how a cook using cups and spoons would measure this:
  - Use cup / tbsp / tsp whenever that is a normal kitchen measure (flour, sugar, spices, liquids, oils, butter, cocoa, salt, baking powder).
  - Liquids: 1 cup=240 ml, 1 tbsp=15 ml, 1 tsp=5 ml. Prefer cups at ≥¼ cup, tbsp at ≥1 tbsp, else tsp.
  - Solids given in grams: convert to cups/tbsp/tsp using the densities above — NOT to ounces or pounds.
  - If cups/spoons are unnatural (a steak, a whole chicken, dry pasta by package weight, a can), copy the source quantity into spoons with a canonical unit. Do not invent ounces.
  - Count items (eggs, cloves, slices), pinches, cans, packages: copy the same quantity into BOTH metric and spoons.
- NEVER put flour, sugar, butter, cheese, meat, chocolate, cocoa, spices, or other solids in ml.`;

/**
 * A remix take's ingredient (PIN-206): the recipe's own amount and only the conversion it needs. Most of a take's
 * answer is ingredients, and a take is written at about 35 tokens a second, so `spoons` for an amount already in
 * cups, or `metric` for one already in grams, was time spent copying. withCopiedAmounts fills those in.
 */
export const TAKE_INGREDIENT_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    quantity: { type: 'number' },
    unit: { type: 'string' },
    part: { type: 'string', description: 'Only when the original list has headings: the heading this ingredient goes under.' },
    metric: {
      ...INGREDIENT_AMOUNT_SCHEMA,
      description: 'Only when quantity+unit is not already g, kg, ml or liter, and not a count.',
    },
    spoons: {
      ...INGREDIENT_AMOUNT_SCHEMA,
      description: 'Only when quantity+unit is in g, kg, ml or liter.',
    },
  },
  required: ['name', 'quantity', 'unit'],
};

export const TAKE_MEASUREMENT_RULES = `- quantity + unit: the amount in the recipe's own units and language, as the original writes its amounts.
- If an ingredient has no amount (the original gave none), set quantity to 0 and unit to "" (or "to taste" only when the original says to taste), with no metric or spoons.
- Each ingredient with an amount gets at most ONE conversion, into the other measuring system. metric and spoons units MUST be canonical English: g, kg, ml, liter, cup, tbsp, tsp, pinch, clove, slice, can, package, stick, or "" for countable pieces.
  - Amount in cups, spoons, oz, lb or another non-metric unit → add metric: how a cook with a scale or measuring jug measures it. Solids, powders, pastes, butter, cheese, chocolate, meat, pasta, nuts, cocoa, spices, salt, baking powder/soda, honey, syrup → g or kg, NEVER ml. True liquids only (water, milk, stock, oil, vinegar, wine, juice, extracts, soy sauce) → ml or liter.
  - Amount in g, kg, ml or liter → add spoons: cup / tbsp / tsp when that is a normal kitchen measure (flour, sugar, spices, liquids, oils, butter, cocoa, salt). If cups or spoons are unnatural (a steak, a whole chicken, pasta by weight), leave spoons out. Never oz or lb.
  - Counts (eggs, cloves, slices, cans, packages, pinches): no metric and no spoons.
  - Densities: all-purpose flour 1 cup≈120 g; granulated sugar 1 cup≈200 g; packed brown sugar 1 cup≈220 g; butter 1 tbsp≈14 g / 1 cup≈227 g; cocoa 1 cup≈85 g; honey 1 tbsp≈21 g; salt 1 tsp≈6 g; baking powder/soda 1 tsp≈4–5 g; uncooked rice 1 cup≈185 g; oats 1 cup≈90 g; chopped onion 1 cup≈160 g. Liquids: 1 cup=240 ml, 1 tbsp=15 ml, 1 tsp=5 ml.
  - Round grams and ml to whole numbers (0.5 g allowed under 5 g). For spoons, prefer cups at ≥¼ cup, tbsp at ≥1 tbsp, else tsp.`;

export type IngredientAmount = { quantity: number; unit: string };

export type DualIngredient = {
  /** The heading it is listed under ("For the sauce"); left out in a recipe with one plain list. */
  part?: string;
  name: string;
  quantity: number;
  unit: string;
  metric?: IngredientAmount;
  spoons?: IngredientAmount;
};

const COUNT_LIKE = new Set([
  'clove',
  'slice',
  'pinch',
  'can',
  'package',
  'stick',
]);

function canonicalizeUnit(unit: string): string {
  const trimmed = unit.trim();
  if (!trimmed) return '';
  if (isKnownCulinaryUnit(trimmed)) return canonicalUnitKey(trimmed);
  return trimmed;
}

function parseAmount(value: unknown): IngredientAmount | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const quantity = Number(record.quantity);
  if (!Number.isFinite(quantity) || quantity < 0) return undefined;
  const unit = typeof record.unit === 'string' ? canonicalizeUnit(sanitizeLlmText(record.unit)) : '';
  return { quantity, unit };
}

export function parseIngredientAmount(value: unknown): IngredientAmount | undefined {
  return parseAmount(value);
}

function isCountLikeUnit(unit: string): boolean {
  const key = canonicalUnitKey(unit);
  return isCountUnit(unit) || COUNT_LIKE.has(key);
}

function isTasteUnit(unit: string): boolean {
  return /^(to taste|al gusto|au goût|לפי הטעם|по вкусу|حسب الذوق)$/i.test(unit.trim());
}

/**
 * Canonicalize dual amounts from the model. Count-like items that omitted
 * metric/spoons get the source copied into both so the toggle stays stable.
 */
export function normalizeDualIngredient(ingredient: DualIngredient): DualIngredient {
  const name = sanitizeLlmText(ingredient.name ?? '');
  const quantity = Number(ingredient.quantity);
  const unit = typeof ingredient.unit === 'string' ? sanitizeLlmText(ingredient.unit) : '';
  const part = cleanPart(ingredient.part);
  const source: DualIngredient = {
    ...(part ? { part } : {}),
    name,
    quantity: Number.isFinite(quantity) ? quantity : 0,
    unit,
  };

  if (source.quantity <= 0 && !isTasteUnit(source.unit)) {
    return { ...source, quantity: 0 };
  }

  let metric = parseAmount(ingredient.metric);
  let spoons = parseAmount(ingredient.spoons);

  if (isCountLikeUnit(source.unit)) {
    const copied = { quantity: source.quantity, unit: canonicalizeUnit(source.unit) };
    if (!metric) metric = copied;
    if (!spoons) spoons = copied;
  }

  return {
    ...source,
    ...(metric ? { metric } : {}),
    ...(spoons ? { spoons } : {}),
  };
}

export function mapDualIngredients(ingredients: DualIngredient[] | undefined): DualIngredient[] {
  const rows = (ingredients ?? []).map((ingredient) => normalizeDualIngredient(withoutRangeInUnit(ingredient)));
  return joinSplitRanges(tidyParts(rows));
}

/** A part's heading on one line, without a closing colon, cut to the limit. Undefined when there is none. */
export function cleanPart(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = sanitizeLlmText(value).replace(/\s+/g, ' ').replace(/\s*[:：]+\s*$/, '').trim();
  return truncateChars(text, RECIPE_LIMITS.ingredientPartChars).trim() || undefined;
}

/**
 * Parts the apps can show as headings: each part's rows together, in the order the parts first appear. A row the model
 * left without a part after a named one belongs to it. One part on every row ("Ingredients") says nothing, so it goes.
 */
function tidyParts(ingredients: DualIngredient[]): DualIngredient[] {
  if (!ingredients.some((row) => row.part)) return ingredients;
  let current: string | undefined;
  const rows = ingredients.map((row) => {
    current = row.part ?? current;
    return current ? { ...row, part: current } : row;
  });
  const parts = [...new Set(rows.map((row) => row.part))];
  if (parts.length === 1) return rows.map(({ part: _part, ...row }) => row);
  return parts.flatMap((part) => rows.filter((row) => row.part === part));
}

const NUMBER = String.raw`(?:\d*\s*[½¼¾⅓⅔⅛]|\d+\s+\d+\s*/\s*\d+|\d+\s*/\s*\d+|\d+(?:[.,]\d+)?)`;
/** What joins a range's two ends, in the languages recipes come in: "2-3", "2 to 3", "1 or 2", "12 à 15", "2 עד 3". */
const RANGE_JOIN = '([-–—]|(?:to|or|a|o|à|ou|bis|oder|до|или|עד|או|إلى|أو|hasta|حتى)\\s)';
/** "-3 cloves" or "to 3 cloves" (the quantity is the range's start), or "2-3 cloves" (the whole range). */
const RANGE_AT_START = new RegExp(`^\\s*(${NUMBER})?\\s*${RANGE_JOIN}\\s*(${NUMBER})(?![\\d/.,])\\s*`, 'i');

function readNumber(text: string): number {
  return text
    .replace(/[½¼¾⅓⅔⅛]/g, (fraction) => ` ${fraction.normalize('NFKD').replace('⁄', '/')}`)
    .trim()
    .replace(',', '.')
    .replace(/\s*\/\s*/g, '/')
    .split(/\s+/)
    .reduce((sum, part) => {
      const [top, bottom] = part.split('/').map(Number);
      return sum + (bottom ? top / bottom : top);
    }, 0);
}

/**
 * The model sometimes leaves the rest of a range in the unit: 2 + "-3 cloves" for "2-3 cloves". It reads fine until
 * the recipe is scaled ("4 -3 cloves"), so only the unit word is kept. A size that isn't this amount's range stays
 * ("1" + "14-16 oz can").
 */
function withoutRangeInUnit(ingredient: DualIngredient): DualIngredient {
  const unit = typeof ingredient.unit === 'string' ? ingredient.unit : '';
  const quantity = Number(ingredient.quantity);
  const match = RANGE_AT_START.exec(unit);
  if (!match || !(quantity > 0)) return ingredient;
  const start = match[1] === undefined ? quantity : readNumber(match[1]);
  const end = readNumber(match[3]);
  // A word can join other things: "1" + "a 400 g can".
  const tooFar = /\p{L}/u.test(match[2]) && end > quantity * 4;
  if (Math.abs(start - quantity) > 0.01 || end <= quantity || tooFar) return ingredient;
  return { ...ingredient, unit: unit.slice(match[0].length) };
}

/**
 * "2-3 onions" written as two rows, 2 onions and 3 onions (Dec 2026): the second row goes, or the shopping list adds
 * them up to 5. Only for neighbours in the same part with the same name and unit, where the second amount is larger
 * but at most double: the same ingredient in another part is a row of its own.
 */
function joinSplitRanges(ingredients: DualIngredient[]): DualIngredient[] {
  const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  // "1 scoop" and "2 scoops": units we don't know have no canonical form.
  const unitKey = (unit: string) => canonicalizeUnit(unit).toLowerCase().replace(/s$/, '');
  return ingredients.filter((row, index) => {
    const before = ingredients[index - 1];
    if (!before || !(before.quantity > 0)) return true;
    const sameRow = before.part === row.part && sameText(before.name, row.name) && unitKey(before.unit) === unitKey(row.unit);
    return !(sameRow && row.quantity > before.quantity && row.quantity <= before.quantity * 2);
  });
}

const METRIC_KEYS = new Set(['g', 'kg', 'ml', 'liter']);
const SPOON_KEYS: Record<string, string> = {
  cup: 'cup',
  tbsp: 'tbsp',
  tablespoon: 'tbsp',
  tsp: 'tsp',
  teaspoon: 'tsp',
};

/**
 * The side a take's model left out because it is the recipe's own amount (PIN-206): grams copied into metric, cups and
 * spoons copied into spoons, a bare count (2 eggs) into both. Named counts (cloves, cans) are already copied by
 * normalizeDualIngredient. A side the model wrote is kept.
 */
export function withCopiedAmounts(ingredient: DualIngredient): DualIngredient {
  if (!(ingredient.quantity > 0)) return ingredient;
  const key = canonicalUnitKey(ingredient.unit.trim());
  const own = (unit: string): IngredientAmount => ({ quantity: ingredient.quantity, unit });
  if (key === '') {
    return { ...ingredient, metric: ingredient.metric ?? own(''), spoons: ingredient.spoons ?? own('') };
  }
  if (!ingredient.metric && METRIC_KEYS.has(key)) return { ...ingredient, metric: own(key) };
  if (!ingredient.spoons && SPOON_KEYS[key]) return { ...ingredient, spoons: own(SPOON_KEYS[key]) };
  return ingredient;
}
