/**
 * Turning a cooking note into a change to the recipe (PIN-237, ADR 039). "Less garlic next time" offers "Update my
 * recipe", with the exact new amount. Nothing changes without a yes.
 *
 * One ingredient a little less or more is worked out here, on the device. Leaving something out, or steps that quote
 * the amount in a way `stepAmountChange.ts` can't rewrite, goes through the existing remix sheet with a ready request,
 * so the cook sees the model's version before using it.
 */
import type { TFunction } from 'i18next';

import { fitInstruction, normalizeFoodText } from './avoidList';
import type { MeasurementSystem } from './convertMeasurement';
import { MEASURE_KEYS, unitKey } from './convertStepAmounts';
import { isCountUnit, type CulinaryUnitLanguage } from './culinaryUnits';
import { displayIngredientAmount } from './displayIngredientAmount';
import { quantityReadsAsPinch } from './formatQuantity';
import { isValidIngredientAmount, scaleIngredients, scaleQuantity } from './ingredientAmounts';
import { isEgg, roundForKitchen } from './kitchenRounding';
import { ingredientHas, parseNoteTweaks, type NoteTweak } from './noteTweaks';
import { changeStepAmounts } from './stepAmountChange';
import type { UnitSystem } from './unitSystem';
import type { Ingredient, IngredientAmount, Instruction, Recipe } from '../types/recipe';

export type NoteAmountChange = { before: Ingredient; after: Ingredient };

export type NoteUpdate =
  /** Ready to save: the new amounts, and the steps that agree with them. */
  | { kind: 'amounts'; changes: NoteAmountChange[]; ingredients: Ingredient[]; instructions: Instruction[] }
  /** Needs the steps rewritten: what to ask the remix for. */
  | { kind: 'remix'; instruction: string };

/** "Less" has no number, so it is about a third less, and "more" half as much again, at the nearest amount a kitchen can measure. */
const TIMES = { less: 2 / 3, more: 1.5 } as const;

const THIRDS_AND_QUARTERS = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4];
const QUARTERS = [0, 1 / 4, 1 / 2, 3 / 4];
const HALVES = [0, 1 / 2];
const WHOLE = [0];
/** Things with a measure's place in the list that are no amount. */
const NO_AMOUNT = new Set(['to taste', 'for frying', 'for serving']);

/** The fractions this can be measured in, around `quantity`. Null: grams and millilitres, which have their own steps. */
function fractionsFor(quantity: number, unit: string, name: string): number[] | null {
  const key = unitKey(unit);
  if (['g', 'kg', 'ml', 'liter'].includes(key)) return null;
  if (key === 'cup') return quantity <= 3 ? THIRDS_AND_QUARTERS : HALVES;
  if (key === 'tsp') return quantity <= 2 ? QUARTERS : HALVES;
  if (key === 'tbsp') return quantity < 1 ? QUARTERS : HALVES;
  if (MEASURE_KEYS.has(key)) return QUARTERS;
  if (isEgg(name)) return WHOLE;
  // Half an onion is fine; "1½ garlic cloves" is not worth it once there are a few.
  const halves = !unit.trim() || isCountUnit(unit) || ['stick', 'bunch', 'handful'].includes(key);
  return halves && quantity < 2 ? HALVES : WHOLE;
}

/** The nearest measurable amount to `quantity` × `times`, really less (or more) than before. Null when there is none. */
function nextQuantity(quantity: number, unit: string, name: string, times: number): number | null {
  const target = quantity * times;
  const less = times < 1;
  const moved = (value: number) => (less ? value < quantity * 0.95 : value > quantity * 1.05);
  const fractions = fractionsFor(quantity, unit, name);
  if (!fractions) {
    const rounded = roundForKitchen(target, unit, name);
    return rounded > 0 && moved(rounded) ? rounded : null;
  }
  const around = Math.floor(target);
  const options = [around - 1, around, around + 1, around + 2].flatMap((whole) => fractions.map((part) => whole + part));
  if (unitKey(unit) === 'tsp' || unitKey(unit) === 'cup') options.push(1 / 8);
  const fits = options.filter((value) => value > 0 && moved(value));
  if (fits.length === 0) return null;
  const best = fits.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
  return Math.round(best * 100) / 100;
}

function nextSide(side: IngredientAmount | undefined, main: IngredientAmount, next: number, name: string): IngredientAmount | undefined {
  if (!isValidIngredientAmount(side) || side.quantity <= 0) return side;
  if (unitKey(side.unit) === unitKey(main.unit) && side.quantity === main.quantity) return { ...side, quantity: next };
  const times = next / main.quantity;
  return { ...side, quantity: nextQuantity(side.quantity, side.unit, name, times) ?? scaleQuantity(side.quantity, times) };
}

/** The ingredient with a new amount, or null when it has none to change, or nothing less can be measured. */
function withNewAmount(ingredient: Ingredient, tweak: NoteTweak): Ingredient | null {
  const { quantity, unit, name } = ingredient;
  if (tweak.kind === 'without') return null;
  if (!Number.isFinite(quantity) || quantity <= 0 || quantityReadsAsPinch(quantity, unit)) return null;
  if (NO_AMOUNT.has(unitKey(unit)) || !isShown(ingredient)) return null;
  const next = nextQuantity(quantity, unit, name, tweak.times ?? TIMES[tweak.kind]);
  if (next === null) return null;
  const after: Ingredient = { ...ingredient, quantity: next };
  const main = { quantity, unit };
  if (ingredient.metric) after.metric = nextSide(ingredient.metric, main, next, name);
  if (ingredient.spoons) after.spoons = nextSide(ingredient.spoons, main, next, name);
  return (['original', 'metric'] as const).every(
    (system) => displayIngredientAmount(ingredient, { system }) !== displayIngredientAmount(after, { system }),
  )
    ? after
    : null;
}

const isShown = (ingredient: Ingredient) =>
  (['original', 'metric'] as const).every((system) => /\d|[¼-¾⅐-⅞]/.test(displayIngredientAmount(ingredient, { system })));

type Noted = Pick<Recipe, 'cook_note' | 'ingredients' | 'instructions'>;

function requestFor(tweaks: NoteTweak[]): string {
  const asks = tweaks.map(({ kind, food, times }) => {
    if (kind === 'without') return `Make it without ${food}`;
    if (times === 0.5) return `Use half as much ${food}`;
    if (times === 2) return `Use twice as much ${food}`;
    return `Use ${kind} ${food}`;
  });
  return [...asks, 'Keep the rest of the dish the same'].join('. ');
}

/**
 * What the note asks of this recipe, or null when there is nothing to offer: no clear wish, an ingredient with no
 * amount ("salt, to taste"), or one that can't be less (1 egg). `recipe` is the text on screen, in `language`.
 */
export function noteUpdate(recipe: Noted, language: CulinaryUnitLanguage): NoteUpdate | null {
  const names = recipe.ingredients.map((ingredient) => ingredient.name);
  let ingredients = recipe.ingredients;
  let instructions = recipe.instructions;
  let rewrite = false;
  const changes: NoteAmountChange[] = [];
  const wishes: NoteTweak[] = [];

  for (const tweak of parseNoteTweaks(recipe.cook_note, names)) {
    const rows = names.flatMap((name, index) => (ingredientHas([name], tweak.food) ? [index] : []));
    if (tweak.kind === 'without') {
      wishes.push(tweak);
      rewrite = true;
      continue;
    }
    const changed = rows.map((index) => withNewAmount(ingredients[index], tweak));
    if (changed.every((row) => row === null)) continue;
    wishes.push(tweak);
    const [index] = rows;
    const after = changed[0];
    // Garlic and garlic powder, butter for the dough and for the sauce: which one is for the model and the cook to see.
    // A name with its own number in it ("garlic, about 3 cloves") would contradict the new amount.
    if (rows.length !== 1 || !after || /\p{N}/u.test(names[index])) {
      rewrite = true;
      continue;
    }
    const steps = changeStepAmounts(instructions, ingredients, index, after, language);
    if (!steps) {
      rewrite = true;
      continue;
    }
    changes.push({ before: ingredients[index], after });
    ingredients = ingredients.map((ingredient, at) => (at === index ? after : ingredient));
    instructions = steps;
  }

  if (wishes.length === 0) return null;
  return rewrite ? { kind: 'remix', instruction: requestFor(wishes) } : { kind: 'amounts', changes, ingredients, instructions };
}

/**
 * What to offer right after a note was saved, or null. Not for a note the recipe already follows, nor one the cook
 * said no to. `canRemix`: false for a guest, who has no remixes, so only a change worked out on the phone is offered.
 */
export function noteToOffer({
  recipeId,
  note,
  shown,
  original,
  language,
  declined,
  canRemix,
}: {
  recipeId: string;
  note: string;
  /** The text on screen. */
  shown: Pick<Recipe, 'ingredients' | 'instructions'>;
  original: Recipe['kitchen_original'] | null | undefined;
  language: CulinaryUnitLanguage;
  declined: string[];
  canRemix: boolean;
}): NoteUpdate | null {
  if (!note.trim() || noteIsInRecipe(note, original) || declined.includes(noteAnswerKey(recipeId, note))) return null;
  const update = noteUpdate({ cook_note: note, ingredients: shown.ingredients, instructions: shown.instructions }, language);
  return update?.kind === 'remix' && !canRemix ? null : update;
}

/** The remix request with the cook's allergies after it, so leaving one thing out never brings another in. */
export function noteRemixInstruction(update: Extract<NoteUpdate, { kind: 'remix' }>, allergies: string | null): string {
  return fitInstruction([update.instruction, allergies]) ?? update.instruction;
}

// ── A note that is in the recipe already ─────────────────────────────────────

const sameNote = (a: string, b: string) => normalizeFoodText(a) === normalizeFoodText(b);

/**
 * The recipe already does what its note says: an update was made from this very note. The kept original remembers the
 * note, so it holds on every device, and going back to the original ends it.
 */
export function noteIsInRecipe(note: string | null | undefined, original: Recipe['kitchen_original'] | null | undefined): boolean {
  const from = original?.from_note;
  return Boolean(from && note?.trim() && sameNote(from, note));
}

/** How a "no" to this note is remembered. Another note on the same recipe has another key. */
export function noteAnswerKey(recipeId: string, note: string): string {
  return `${recipeId}:${normalizeFoodText(note)}`;
}

/** The remembered answers with this one added: one for each recipe, since it has one note. */
export function withNoteAnswer(answers: string[], key: string, max = 100): string[] {
  const recipe = key.slice(0, key.indexOf(':') + 1);
  return [...answers.filter((answer) => !answer.startsWith(recipe)), key].slice(-max);
}

// ── Words ────────────────────────────────────────────────────────────────────

const RTL = /[֐-ࣿ]/;
const LTR = /[A-Za-zÀ-ɏЀ-ӿ]/;
const isolated = (text: string) => `⁨${text}⁩`;

type Reading = {
  system: MeasurementSystem;
  units: UnitSystem;
  /** The recipe text's language, for unit words. */
  language: CulinaryUnitLanguage;
  /** The recipe's own servings, and the ones on screen. */
  ownServings: number;
  servings: number;
};

/**
 * One change as the cook reads it: "Garlic: 2 cloves instead of 3 cloves", in their units and at the servings on
 * screen. Where rounding shows the same amount twice, at the recipe's own servings, and it says so.
 */
export function noteChangeText({ before, after }: NoteAmountChange, reading: Reading, t: TFunction): string {
  const amounts = (servings: number) =>
    scaleIngredients([before, after], reading.ownServings, servings).map((ingredient) =>
      displayIngredientAmount(ingredient, { system: reading.system, language: reading.language, units: reading.units }),
    );
  const shown = amounts(reading.servings);
  const own = shown[0] === shown[1];
  const [from, to] = own ? amounts(reading.ownServings) : shown;
  const name = before.name.split(/[,،(]/)[0].trim() || before.name;
  const food = name.charAt(0).toLocaleUpperCase() + name.slice(1);
  let line = t('madeYours.noteChange', { food, to, from });
  if (RTL.test(line) && LTR.test(line)) line = t('madeYours.noteChange', { food: isolated(food), to: isolated(to), from: isolated(from) });
  return own ? `${line} (${t('madeYours.servings', { n: reading.ownServings })})` : line;
}

/** What "What changed" says afterwards: an earlier adaptation's words stay, since they are still true. */
export function noteUpdateSummary(changes: NoteAmountChange[], reading: Omit<Reading, 'servings'>, earlier: string | null | undefined, t: TFunction): string {
  const lines = changes.map((change) => noteChangeText(change, { ...reading, servings: reading.ownServings }, t));
  return [earlier?.trim(), ...lines].filter(Boolean).join(' · ');
}
