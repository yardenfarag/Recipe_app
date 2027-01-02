/**
 * The shopping list of an event (PIN-223): the ingredients of every dish at the amounts the guests need, the same
 * ingredient from two dishes on one line, and what is at home set apart to check.
 */
import type { Ingredient, IngredientAmount, RecipeCourse } from '../../types/recipe';
import type { ShoppingListIncomingItem } from '../../types/shoppingList';
import { keepMixedNumbers } from '../bidi';
import type { MeasurementSystem } from '../convertMeasurement';
import { canonicalUnitKey, isCountUnit, type CulinaryUnitLanguage } from '../culinaryUnits';
import { readDietWords } from '../dietWords';
import { displayIngredientAmount } from '../displayIngredientAmount';
import { guessedAmount, isValidIngredientAmount, pickIngredientAmount } from '../ingredientAmounts';
import { roundForKitchen } from '../kitchenRounding';
import { foodWords, homeCovers } from '../pantry';
import { readFoodName } from '../shopping/foodName';
import { SHOPPING_AISLE_ORDER, shoppingAisleForName, type ShoppingAisle } from '../shoppingAisles';
import type { UnitSystem } from '../unitSystem';

/** A dish with its recipe, ready to shop for. */
export type ShoppingDish = {
  id: string;
  title: string;
  course: RecipeCourse;
  /** The recipe in the Library, to remember on the list line. */
  recipeId: string | null;
  /** In the app language. */
  ingredients: Ingredient[];
  /** The same rows as the recipe writes them, to match the aisles and the pantry. */
  ownNames: string[];
  /** How many times the recipe (amountFor). */
  times: number;
};

export type ShoppingLine = {
  key: string;
  name: string;
  /** One, or more when two recipes measure it in ways that don't add up ("2 cans" and "300 g"). None: not said. */
  amounts: IngredientAmount[];
  /** Titles of the dishes that use it. */
  dishes: string[];
  aisle: ShoppingAisle;
  atHome: boolean;
  items: ShoppingListIncomingItem[];
};

/** English words about how it's cut or bought, not about what it is. */
const PREP = new Set([
  'chopped', 'minced', 'diced', 'sliced', 'grated', 'shredded', 'crushed', 'peeled', 'fresh', 'freshly', 'finely', 'roughly', 'thinly', 'large', 'small', 'medium',
  'softened', 'melted', 'cold', 'warm', 'ripe', 'extra', 'virgin', 'optional', 'organic', 'cubed', 'halved', 'cooked', 'rinsed', 'drained', 'unsalted', 'toasted', 'clove',
]);
const WATER = new Set(['water', 'warm water', 'hot water', 'cold water', 'boiling water', 'ice', 'ice cube', 'agua', 'מים', 'вода', 'ماء']);

function withoutPrep(words: string[]): string {
  const plain = words.filter((word) => !PREP.has(word));
  return (plain.length > 0 ? plain : words).join(' ');
}

/** The food itself, without what follows a comma or stands in brackets: for the aisle, and to leave water out. */
const mainFood = (name: string) => withoutPrep(foodWords(name.replace(/\([^)]*\)/g, ' ').split(',')[0]));

/**
 * Names with the same key are one thing to buy: "Garlic cloves, minced" and "garlic". After a comma or in brackets
 * only preparation is left out, as on the shopping list (ADR 057), and what either of its names says it is made
 * without always counts, however it is written: "flour, gluten-free" and "gluten-free flour", never "flour" (PIN-267).
 */
function buyKey(name: string, own: string, amount: IngredientAmount): string {
  const { rest, marks } = readDietWords(foodWords(readFoodName(name, amount).name));
  const without = new Set([...marks, ...readDietWords(foodWords(own)).marks]);
  return [withoutPrep(rest), ...[...without].sort()].filter(Boolean).join(' -');
}

const TO_GRAMS: Record<string, number> = { g: 1, kg: 1000, oz: 28.35, lb: 453.6 };
const TO_ML: Record<string, number> = { ml: 1, liter: 1000, tsp: 5, tbsp: 15, cup: 240 };

type Row = { amount: IngredientAmount; metric: IngredientAmount | null };

/** Adds up what one ingredient needs across its dishes. */
function addUp(rows: Row[], name: string): IngredientAmount[] {
  const measured = rows.filter((row) => row.amount.quantity > 0);
  if (measured.length === 0) return [];
  const unitOf = (amount: IngredientAmount) => (isCountUnit(amount.unit) ? '' : canonicalUnitKey(amount.unit));
  const sum = (amounts: IngredientAmount[]) => amounts.reduce((total, amount) => total + amount.quantity, 0);
  const round = (quantity: number, unit: string): IngredientAmount => ({ quantity: roundForKitchen(quantity, unit, name), unit });

  const byUnit = new Map<string, IngredientAmount[]>();
  for (const { amount } of measured) byUnit.set(unitOf(amount), [...(byUnit.get(unitOf(amount)) ?? []), amount]);
  if (byUnit.size === 1) return [tidy(round(sum(measured.map((row) => row.amount)), measured[0].amount.unit))];

  // Measured in different ways: grams and millilitres add up where the recipes say them.
  for (const [scale, unit] of [[TO_GRAMS, 'g'], [TO_ML, 'ml']] as const) {
    const inScale = measured.map(({ amount, metric }) => {
      const pick = [amount, metric].find((one) => one && scale[unitOf(one)]);
      return pick ? pick.quantity * scale[unitOf(pick)] : null;
    });
    if (inScale.every((value) => value != null)) return [tidy(round(inScale.reduce<number>((total, value) => total + value!, 0), unit))];
  }
  return [...byUnit.values()].map((amounts) => tidy(round(sum(amounts), amounts[0].unit)));
}

/** 1400 g reads better as 1.4 kg. */
function tidy(amount: IngredientAmount): IngredientAmount {
  const unit = canonicalUnitKey(amount.unit);
  if ((unit === 'g' || unit === 'ml') && amount.quantity >= 1000) {
    return { quantity: Math.round(amount.quantity / 10) / 100, unit: unit === 'g' ? 'kg' : 'liter' };
  }
  return amount;
}

export function eventShopping(
  dishes: ShoppingDish[],
  options: { homeNames: string[]; system: MeasurementSystem; units: UnitSystem },
): ShoppingLine[] {
  const home = options.homeNames.map(foodWords).filter((words) => words.length > 0);
  type Draft = { name: string; own: string; rows: Row[]; dishes: string[]; recipeIds: Set<string | null>; names: Set<string> };
  const drafts = new Map<string, Draft>();

  for (const dish of dishes) {
    dish.ingredients.forEach((ingredient, index) => {
      const name = ingredient.name?.trim();
      if (!name) return;
      const own = dish.ownNames[index]?.trim() || name;
      const food = mainFood(name);
      if (!food || WATER.has(food) || WATER.has(mainFood(own))) return;
      const key = buyKey(name, own, ingredient);
      const draft = drafts.get(key) ?? { name, own, rows: [], dishes: [], recipeIds: new Set(), names: new Set() };
      const amount = pickIngredientAmount(ingredient, options.system, options.units);
      const metric = guessedAmount(ingredient)?.metric ?? ingredient.metric;
      const scale = (one: IngredientAmount): IngredientAmount => ({ quantity: one.quantity * dish.times, unit: one.unit });
      draft.rows.push({
        amount: scale(Number.isFinite(amount.quantity) ? amount : { quantity: 0, unit: amount.unit }),
        metric: isValidIngredientAmount(metric) && metric.quantity > 0 ? scale(metric) : null,
      });
      // The plainest name: "Garlic", not "Garlic cloves, minced".
      if (name.length < draft.name.length) Object.assign(draft, { name, own });
      if (!draft.dishes.includes(dish.title)) draft.dishes.push(dish.title);
      draft.recipeIds.add(dish.recipeId);
      draft.names.add(name).add(own);
      drafts.set(key, draft);
    });
  }

  const lines = [...drafts].map(([key, draft]): ShoppingLine => {
    const amounts = addUp(draft.rows, draft.own);
    const recipeIds = [...draft.recipeIds].filter((id) => id !== null);
    const item = (amount: IngredientAmount | null): ShoppingListIncomingItem => ({
      name: draft.name,
      quantity: amount?.quantity ?? null,
      unit: amount?.unit.trim() || null,
      ...(recipeIds.length === 1 ? { sourceRecipeId: recipeIds[0] } : recipeIds.length > 1 ? { sourceRecipeIds: recipeIds } : {}),
    });
    const aisles = [draft.own, mainFood(draft.own), draft.name].map(shoppingAisleForName);
    return {
      key,
      name: draft.name,
      amounts,
      dishes: draft.dishes,
      aisle: aisles.find((aisle) => aisle !== 'other') ?? 'other',
      atHome: [...draft.names].some((name) => home.some((words) => homeCovers(words, foodWords(name)))),
      items: amounts.length > 0 ? amounts.map(item) : [item(null)],
    };
  });
  const order = (line: ShoppingLine) => SHOPPING_AISLE_ORDER.indexOf(line.aisle);
  return lines.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
}

/** "1.4 kg", or "2 cans + 300 g". Empty when no recipe says how much. */
export function shoppingAmountText(line: Pick<ShoppingLine, 'amounts'>, language: CulinaryUnitLanguage): string {
  return keepMixedNumbers(line.amounts.map((amount) => displayIngredientAmount(amount, { language, units: 'metric' })).filter(Boolean).join(' + '));
}
