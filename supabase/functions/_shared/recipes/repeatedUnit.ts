// A unit that only repeats the ingredient's name: "2 eggs eggs", "4 cloves garlic cloves". Whoever shows the recipe
// writes amount, unit, name, so the word has to be in one of them only.

import { canonicalUnitKey, isCountUnit, isKnownCulinaryUnit } from './culinaryUnits.ts';

type Amount = { quantity: number; unit: string };
type Row = { name: string; quantity: number; unit: string; metric?: Amount; spoons?: Amount };

/** Weights, volumes and phrases: "1 cup rice, about 2 cups cooked" repeats nothing. */
const NOT_A_THING = new Set([
  ...['g', 'kg', 'ml', 'liter', 'oz', 'lb', 'cup', 'tbsp', 'tablespoon', 'tsp', 'teaspoon', 'pinch', 'handful'],
  ...['to taste', 'for frying', 'for serving'],
]);
/** What is taken from the thing counted: "1 lime lime juice" is the juice of 1 lime, and "1 lime juice" isn't. */
const TAKEN =
  String.raw`(?:juice|zest|peel|rind|slices?|wedges?|segments?|rings?|halves|strips?|jugo|zumo|ralladura|c[aá]scara|piel|` +
  String.raw`rodajas?|jus|zestes?|écorce|saft|schale|abrieb|מיץ|גריד\p{L}*|קליפ\p{L}*|פרוס(?:ות|ת)|פלח(?:י|ים)?|` +
  String.raw`сок\p{L}*|цедр\p{L}*|кожур\p{L}*|عصير|برش|بشر|قشر\p{L}*|شرائح)`;
const TAKEN_FROM = new RegExp(String.raw`(?:^|[^\p{L}])${TAKEN}(?=$|[^\p{L}])`, 'iu');
const STARTS_TAKEN = new RegExp(String.raw`^${TAKEN}(?=$|[^\p{L}])`, 'iu');

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
/** "eggs" and "egg", "tomatoes" and "tomato", "berries" and "berry" are the same word. */
const stem = (word: string) =>
  word.replace(/([a-z]{2})ies$/, '$1y').replace(/(o|ch|sh|x)es$/, '$1').replace(/([a-z]{2}[^s])s$/, '$1');
/** The name without its notes: "garlic cloves" of "garlic cloves, minced" and of "garlic cloves (small)". */
const headOf = (name: string) => /^[^,(]*/.exec(name)![0].trim();

/** Every word of the unit is in the name, in the same order. Notes in brackets only count for a unit that has them. */
function nameHasUnit(unit: string, name: string): boolean {
  const unitWords = wordsOf(unit).map(stem);
  let next = 0;
  for (const word of wordsOf(unit.includes('(') ? name : name.replace(/\([^)]*\)?/g, ' '))) {
    if (stem(word) === unitWords[next]) next += 1;
  }
  return unitWords.length > 0 && next === unitWords.length;
}

/** "garlic cloves, minced" counted in cloves is "garlic, minced"; "cans of coconut milk" is "coconut milk". */
function nameWithoutContainer(name: string, unit: string): string {
  const head = headOf(name);
  const notes = name.trim().slice(head.length).trim();
  const words = head.split(/\s+/);
  const isUnit = (word: string) => stem(word.toLowerCase()) === stem(unit.toLowerCase());
  let kept: string;
  if (isUnit(words[words.length - 1])) {
    kept = words.slice(0, -1).join(' ');
    // "elote en lata": the word belongs to the phrase.
    if (/(?:^|\s)\S{1,2}$/.test(kept)) return name;
  } else if (isUnit(words[0])) {
    kept = words.slice(1).join(' ').replace(/^(?:(?:of|de|del|di|du|des)\s+|d['’])/i, '');
  } else {
    return name;
  }
  return kept + (notes.startsWith('(') ? ' ' : '') + notes;
}

/** The row with a repeated word taken out: of the name when the unit is a real one, or else of the unit. */
export function withoutRepeatedUnit<T extends Row>(row: T): T {
  const unit = row.unit.trim();
  const key = canonicalUnitKey(unit);
  if (!unit || !(row.quantity > 0) || NOT_A_THING.has(key) || !nameHasUnit(unit, row.name)) return row;

  const head = headOf(row.name);
  const isContainer = isKnownCulinaryUnit(unit) && !isCountUnit(unit);
  // "1 can" + "chickpeas, drained, 15-oz can": the can in the notes says which one.
  if (isContainer && !nameHasUnit(unit, head)) return row;
  // "2 cloves cloves" is the spice: the unit is the whole name, so it goes, as for eggs.
  if (isContainer && wordsOf(head).length > 1) {
    const name = nameWithoutContainer(row.name, unit);
    return name === row.name ? row : { ...row, name };
  }

  let name = row.name;
  if (TAKEN_FROM.test(head) && !TAKEN_FROM.test(unit)) {
    // "1 lemon" + "lemon juice" becomes "1 lemon, juice". In another order ("jus de citron") it stays as written.
    const part = head.slice(unit.length).trim();
    const measured = [row.metric, row.spoons].some((side) => side && NOT_A_THING.has(canonicalUnitKey(side.unit)));
    if (measured || !head.toLowerCase().startsWith(`${unit.toLowerCase()} `) || !STARTS_TAKEN.test(part)) return row;
    name = `${head.slice(0, unit.length)}, ${row.name.trim().slice(unit.length).trim()}`;
  }

  const side = (amount?: Amount) =>
    amount && !NOT_A_THING.has(canonicalUnitKey(amount.unit)) && nameHasUnit(amount.unit, row.name)
      ? { ...amount, unit: '' }
      : amount;
  return {
    ...row,
    name,
    unit: '',
    ...(row.metric ? { metric: side(row.metric) } : {}),
    ...(row.spoons ? { spoons: side(row.spoons) } : {}),
  };
}
