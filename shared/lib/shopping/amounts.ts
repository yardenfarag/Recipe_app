/**
 * Adds up what several lines need of one food (PIN-257, ADR 057). Only amounts that can really be added are: cups
 * with spoons, grams with kilos. The rest are shown side by side, "2 + 200 g".
 */
import type { IngredientAmount } from '../../types/recipe';
import { keepMixedNumbers } from '../bidi';
import { convertToMetric, convertToSpoons } from '../convertMeasurement';
import { canonicalUnitKey, isCountUnit, type CulinaryUnitLanguage, localizeCulinaryUnit } from '../culinaryUnits';
import { formatQuantity } from '../formatQuantity';
import { isTasteUnit } from '../ingredientAmounts';

export type ListAmount = { quantity: number | null; unit: string | null };

/** Words where a unit goes that say how to use it, not how much. A number in front of them means nothing. */
const USE_PHRASE =
  /^(to|for|as|al|para|по|для|حسب|לפי)\s|^(a gusto|להגשה|לקישוט|לטיגון|לכיסוי|לציפוי|לשימון|לפיזור|للتزيين|للتقديم|للقلي|للدهن|optional|opcional|לא חובה)$/i;

export function isUsePhrase(unit: string | null | undefined): boolean {
  const text = unit?.trim() ?? '';
  const key = canonicalUnitKey(text);
  return USE_PHRASE.test(text) || isTasteUnit(text) || key === 'to taste' || key === 'for frying' || key === 'for serving';
}

const WEIGHT = new Set(['g', 'kg', 'oz', 'lb']);
const SPOONS = new Set(['cup', 'tbsp', 'tablespoon', 'tsp', 'teaspoon']);
const VOLUME = new Set([...SPOONS, 'ml', 'liter']);
const SAME_UNIT: Record<string, string> = { tablespoon: 'tbsp', teaspoon: 'tsp' };

const round = (quantity: number) => Math.round(quantity * 100) / 100;

function unitKey(unit: string): string {
  if (!unit || isCountUnit(unit)) return '';
  const key = canonicalUnitKey(unit);
  return SAME_UNIT[key] ?? key;
}

function addOneKind(amounts: IngredientAmount[]): IngredientAmount {
  const keys = new Set(amounts.map((amount) => unitKey(amount.unit)));
  const total = (list: IngredientAmount[]) => round(list.reduce((sum, amount) => sum + amount.quantity, 0));
  const [key] = keys;
  if (keys.size === 1) {
    const sum = { quantity: total(amounts), unit: amounts[0].unit };
    return amounts.length > 1 && (key === 'g' || key === 'ml') && sum.quantity >= 1000 ? convertToMetric(sum.quantity, key) : sum;
  }
  const inBase = (amount: IngredientAmount) => {
    const metric = convertToMetric(amount.quantity, amount.unit);
    return metric.quantity * (metric.unit === 'kg' || metric.unit === 'liter' ? 1000 : 1);
  };
  const base = amounts.reduce((sum, amount) => sum + inBase(amount), 0);
  const unit = WEIGHT.has(key) ? 'g' : 'ml';
  const asWritten = [...keys].every((one) => SPOONS.has(one)) || [...keys].every((one) => one === 'oz' || one === 'lb');
  return asWritten ? convertToSpoons(base, unit, 'us') : convertToMetric(base, unit);
}

/** The total of several lines: one amount, or more when they don't add up. Lines without a number add nothing. */
export function addAmounts(lines: ListAmount[]): IngredientAmount[] {
  const kinds = new Map<string, IngredientAmount[]>();
  for (const { quantity, unit } of lines) {
    if (quantity == null || !Number.isFinite(quantity) || quantity <= 0 || isUsePhrase(unit)) continue;
    const amount = { quantity, unit: unit?.trim() ?? '' };
    const key = unitKey(amount.unit);
    const kind = WEIGHT.has(key) ? 'weight' : VOLUME.has(key) ? 'volume' : `unit:${key}`;
    kinds.set(kind, [...(kinds.get(kind) ?? []), amount]);
  }
  return [...kinds.values()].map(addOneKind);
}

/**
 * "3 cups", "2 + 200 g", or null when no line says how much. A single line with a unit and no number keeps its unit
 * ("bunch"), and "to taste" or "for frying" reads in the app's language, without a number.
 */
export function amountText(lines: ListAmount[], language: CulinaryUnitLanguage): string | null {
  const amounts = addAmounts(lines);
  if (amounts.length > 0) {
    return keepMixedNumbers(amounts.map((amount) => formatQuantity(amount.quantity, amount.unit, language)).filter(Boolean).join(' + ')) || null;
  }
  const units = lines.map((line) => line.unit?.trim() ?? '').filter(Boolean);
  const unit = units.find((one) => !isUsePhrase(one)) ?? units.find((one) => ['to taste', 'for frying', 'for serving'].includes(canonicalUnitKey(one)));
  if (!unit || (lines.length > 1 && !isUsePhrase(unit))) return null;
  return localizeCulinaryUnit(unit, language, 1) || null;
}
