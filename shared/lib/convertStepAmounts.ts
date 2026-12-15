import { convertToSpoons, isImperialWeight, type MeasurementSystem } from './convertMeasurement';
import type { UnitSystem } from './unitSystem';
import {
  canonicalUnitKey,
  culinaryUnitSurfaceForms,
  type CulinaryUnitLanguage,
} from './culinaryUnits';
import { formatQuantity } from './formatQuantity';
import { isValidIngredientAmount } from './ingredientAmounts';
import { roundForKitchen } from './kitchenRounding';
import type { Ingredient, IngredientAmount } from '../types/recipe';

/** Units an amount in a step can be converted between. */
export const MEASURE_KEYS = new Set(['cup', 'tbsp', 'tsp', 'g', 'kg', 'ml', 'liter', 'oz', 'lb']);
/** One-letter aliases ("t", "c") are too ambiguous to find in prose. */
const MIN_FORM_LENGTH = 2;
/** How far after an amount to look for the ingredient it measures. */
const NAME_WINDOW = 48;

const GLYPHS: Record<string, number> = {
  '½': 1 / 2,
  '¼': 1 / 4,
  '¾': 3 / 4,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
};
const GLYPH_CLASS = `[${Object.keys(GLYPHS).join('')}]`;
export const NUMBER = `(?:\\d+\\s*${GLYPH_CLASS}|\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|${GLYPH_CLASS})`;

export function unitKey(unit: string): string {
  const key = canonicalUnitKey(unit);
  if (key === 'tablespoon') return 'tbsp';
  if (key === 'teaspoon') return 'tsp';
  return key;
}

function escapeForm(form: string): string {
  // Dots are optional ("ст. л." / "ст л") and spacing is loose.
  return form
    .replace(/[.*+?^${}()|[\]\\]/g, (char) => (char === '.' ? '' : `\\${char}`))
    .split(/\s+/)
    .map((part) => `${part}\\.?`)
    .join('\\s*');
}

let amountPattern: RegExp | null = null;
const formKeys = new Map<string, string>();

function getAmountPattern(): RegExp {
  if (amountPattern) return amountPattern;
  const forms = culinaryUnitSurfaceForms().filter(
    ({ form, key }) => form.length >= MIN_FORM_LENGTH || key === 'g',
  );
  const usable = forms.filter(({ key }) => MEASURE_KEYS.has(unitKey(key)));
  for (const { form, key } of usable) formKeys.set(form.toLowerCase().replace(/[.\s]/g, ''), unitKey(key));
  const alternation = usable
    .map(({ form }) => form)
    .sort((a, b) => b.length - a.length)
    .map(escapeForm)
    .join('|');
  amountPattern = new RegExp(
    `(${NUMBER})(?:\\s*[-–]\\s*(${NUMBER}))?\\s*(${alternation})(?![\\p{L}\\p{M}])`,
    'giu',
  );
  return amountPattern;
}

export function parseNumber(raw: string): number {
  const text = raw.trim();
  const glyph = text.match(new RegExp(`^(\\d*)\\s*(${GLYPH_CLASS})$`, 'u'));
  if (glyph) return Number(glyph[1] || 0) + GLYPHS[glyph[2]];
  const mixed = text.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = text.match(/^(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  return Number(text.replace(',', '.'));
}

function nameWords(name: string): string[] {
  const words = name
    .toLowerCase()
    .split(/[^\p{L}\p{M}]+/u)
    .filter(Boolean);
  const long = words.filter((word) => word.length >= 3);
  return long.length > 0 ? long : words;
}

type Match = { ingredient: Ingredient; from: IngredientAmount; to: IngredientAmount };

/**
 * The ingredient this amount measures: same unit, name right after it. `sameUnit` also finds one already written in
 * the reader's unit, or with no amount in it: nothing to convert, but there is something to scale.
 */
function findIngredient(
  ingredients: Ingredient[],
  key: string,
  window: string,
  system: MeasurementSystem,
  units: UnitSystem,
  sameUnit: boolean,
): Match | null {
  let best: { match: Match; hits: number; position: number } | null = null;
  for (const ingredient of ingredients) {
    const sides = [ingredient.metric, ingredient.spoons, { quantity: ingredient.quantity, unit: ingredient.unit }];
    const from = sides.find(
      (side): side is IngredientAmount =>
        isValidIngredientAmount(side) && side.quantity > 0 && unitKey(side.unit) === key,
    );
    if (!from) continue;

    let to = system === 'metric' ? ingredient.metric : ingredient.spoons;
    if (!isValidIngredientAmount(to) || to.quantity <= 0) {
      if (!sameUnit) continue;
      to = from;
    }
    // Spoons mode for a Metric reader: a weight in ounces reads in grams, as in the ingredient list.
    if (system === 'original' && units === 'metric' && isImperialWeight(to.unit)) {
      to = isValidIngredientAmount(ingredient.metric) && ingredient.metric.quantity > 0
        ? ingredient.metric
        : convertToSpoons(to.quantity, to.unit, units);
    }
    if (unitKey(to.unit) === key) {
      if (!sameUnit) continue;
      to = from;
    }

    let hits = 0;
    let position = Infinity;
    for (const word of nameWords(ingredient.name)) {
      const index = window.indexOf(word);
      if (index === -1) continue;
      hits += 1;
      position = Math.min(position, index);
    }
    if (hits === 0) continue;
    if (!best || hits > best.hits || (hits === best.hits && position < best.position)) {
      best = { match: { ingredient, from, to }, hits, position };
    }
  }
  return best?.match ?? null;
}

function roundTo(quantity: number, unit: string): number {
  const key = unitKey(unit);
  if (key === 'g' || key === 'ml') {
    return quantity < 5 ? Math.round(quantity * 2) / 2 : Math.round(quantity);
  }
  return quantity;
}

function formatConverted(quantity: number, unit: string, language: CulinaryUnitLanguage | null) {
  return formatQuantity(roundTo(quantity, unit), unit, language);
}

const COUNTED = new RegExp(`(?<![\\p{L}\\d.,/–-])(${NUMBER})(\\s+)([\\p{L}\\p{M}]+)`, 'gu');

/** "egg" and "eggs", "tomato" and "tomatoes": the same word to compare. */
export function stem(word: string): string {
  return /^[a-z]{4,}$/.test(word) ? word.replace(/(?<=[osxh])es$|s$/, '') : word;
}

/** English only: the word's form for the new number, so "1 egg" becomes "2 eggs" and not "2 egg". */
export function wordFor(word: string, before: number, after: number, isName: boolean): string {
  if (!isName || !/^[a-z]{3,}$/i.test(word) || (before <= 1) === (after <= 1)) return word;
  if (after <= 1) return word.replace(/(?<=[osxh])es$|(?<!s)s$/, '');
  return /s$/.test(word) ? word : `${word}${/([sx]|[cs]h|to)$/.test(word) ? 'es' : 's'}`;
}

/**
 * Scales counted things in a step: "Crack in 2 eggs", "2 cloves of garlic". Only a number that is the whole amount in
 * the ingredient list, right before the ingredient or its unit, so "2 minutes" and "add 1 egg at a time" stay.
 */
function scaleCounts(text: string, ingredients: Ingredient[], scale: number, language: CulinaryUnitLanguage | null): string {
  const counted = ingredients
    .filter((ingredient) => ingredient.quantity > 0 && !MEASURE_KEYS.has(unitKey(ingredient.unit)))
    .map((ingredient) => {
      const names = nameWords(ingredient.name).map(stem);
      return { ingredient, names, unit: canonicalUnitKey(ingredient.unit), main: names[names.length - 1] };
    });
  if (counted.length === 0) return text;
  return text.replace(COUNTED, (whole, number: string, gap: string, word: string) => {
    const quantity = parseNumber(number);
    const key = stem(word.toLowerCase());
    const found = counted.find(
      ({ ingredient, names, unit }) =>
        ingredient.quantity === quantity && (names.includes(key) || (unit !== '' && canonicalUnitKey(word) === unit)),
    );
    if (!found) return whole;
    const { ingredient, main } = found;
    const scaled = roundForKitchen(quantity * scale, ingredient.unit, ingredient.name);
    const plural = (language === null || language === 'en') && (key === main || !found.names.includes(key));
    return `${formatQuantity(scaled, '', null)}${gap}${wordFor(word, quantity, scaled, plural)}`;
  });
}

/**
 * Rewrites amounts inside a step ("3 tbsp butter") into the reader's chosen
 * grams/spoons system, using that ingredient's own dual amounts so solids
 * become grams rather than milliliters. Amounts that don't clearly belong to
 * an ingredient (a "4 liter pot") are left as written.
 *
 * `scale` is the reader's servings over the recipe's own. The ingredient list shows scaled amounts, so a step that
 * names one has to agree: "add 400 g pasta" reads "add 200 g pasta" at half. Rounded like the list
 * (`roundForKitchen`). Pass the recipe's own ingredients, not scaled ones.
 */
export function convertStepAmounts(
  text: string,
  ingredients: Ingredient[],
  system: MeasurementSystem,
  language: CulinaryUnitLanguage | null = null,
  units: UnitSystem = 'us',
  scale = 1,
): string {
  if (!text || ingredients.length === 0) return text;
  const scaling = scale !== 1 && Number.isFinite(scale) && scale > 0;
  const source = scaling ? scaleCounts(text, ingredients, scale, language) : text;
  const pattern = getAmountPattern();
  pattern.lastIndex = 0;
  const lower = source.toLowerCase();

  return source.replace(pattern, (whole, low: string, high: string | undefined, unit: string, offset: number) => {
    const key = formKeys.get(unit.toLowerCase().replace(/[.\s]/g, ''));
    if (!key) return whole;
    const end = offset + whole.length;
    const match = findIngredient(ingredients, key, lower.slice(end, end + NAME_WINDOW), system, units, scaling);
    if (!match) return whole;

    const ratio = match.to.quantity / match.from.quantity;
    const shown = (written: string) => {
      const value = parseNumber(written) * ratio;
      return scaling ? roundForKitchen(value * scale, match.to.unit, match.ingredient.name) : value;
    };
    const lowValue = shown(low);
    if (!Number.isFinite(lowValue) || lowValue <= 0) return whole;
    if (!high) return formatConverted(lowValue, match.to.unit, language);

    const highValue = shown(high);
    if (!Number.isFinite(highValue) || highValue <= 0) return whole;
    const highLabel = formatConverted(highValue, match.to.unit, language);
    const lowLabel = formatConverted(lowValue, match.to.unit, language);
    // "30–45 ml": keep the unit once, on the upper bound.
    const lowNumber = lowLabel.split(/\s+/)[0];
    return `${lowNumber}–${highLabel}`;
  });
}
