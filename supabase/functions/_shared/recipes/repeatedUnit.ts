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
const OF = String.raw`(?:\s+(?:of|from|de|du|del|di|von|מחצי))?(?:\s+d['’]|\s+)`;
/** "juice of ½ lemon", "jus de citron vert", "מיץ לימון". */
const FRUIT_LAST = new RegExp(String.raw`^((?:[^,]*\s)?${TAKEN})${OF}(?:(\d+|½|one|una?|an?)\s+)?(\S.*)$`, 'iu');
const SIZES = new Set(['a', 'an', 'whole', 'big', 'large', 'medium', 'small']);
const JOINERS = new Set(['or', 'and', 'of', 'o', 'y', 'u', 'ou', 'oder', 'או', 'или', 'أو']);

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

const isSameWord = (a: string, b: string) => stem(a.toLowerCase()) === stem(b.toLowerCase());

/** "garlic cloves, minced" counted in cloves is "garlic, minced"; "cans of coconut milk" is "coconut milk". */
function nameWithoutContainer(name: string, unit: string): string {
  const head = headOf(name);
  const notes = name.trim().slice(head.length).trim();
  const words = head.split(/\s+/);
  const isUnit = (word: string) => isSameWord(word, unit);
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
  if (!unit || !(row.quantity > 0)) return row;
  // "1 tbsp (juice of 1/2 lime)" + "lime juice" becomes "1 tbsp lime juice (from 1/2 lime)".
  const from = /^(\S+)\s+\((?:juice|zest) of ([^)]+)\)$/i.exec(unit);
  if (from && NOT_A_THING.has(canonicalUnitKey(from[1])) && TAKEN_FROM.test(row.name)) {
    const juice = headOf(row.name);
    return { ...row, unit: from[1], name: `${juice} (from ${from[2]})${row.name.trim().slice(juice.length)}` };
  }
  if (NOT_A_THING.has(key)) return row;
  const fruit = takenFromFruit(row);
  if (fruit) return fruit;
  if (!nameHasUnit(unit, row.name)) return withoutRepeatedPhrase(row);

  const head = headOf(row.name);
  const isContainer = isKnownCulinaryUnit(unit) && !isCountUnit(unit);
  // "1 can" + "chickpeas, drained, 15-oz can": the can in the notes says which one.
  if (isContainer && !nameHasUnit(unit, head)) return row;
  // "2 cloves cloves" is the spice: the unit is the whole name, so it goes, as for eggs.
  if (isContainer && wordsOf(head).length > 1) {
    const name = nameWithoutContainer(row.name, unit);
    if (name !== row.name) return { ...row, name };
    // "3 cloves" + "large cloves of garlic": the unit goes instead. "elote en lata" needs its "1 lata".
    return isSameWord(head.split(/\s+/)[1], unit) && wordsOf(head).length > 2 ? withoutUnit(row, row.name) : row;
  }
  if (TAKEN_FROM.test(head) && !TAKEN_FROM.test(unit)) return row;
  return withoutUnit(row, row.name);
}

/** The row as a plain count of `name`. A converted amount loses its unit too when the name has it; a measure stays. */
function withoutUnit<T extends Row>(row: T, name: string): T {
  const side = (amount?: Amount) =>
    amount && !NOT_A_THING.has(canonicalUnitKey(amount.unit)) && (nameHasUnit(amount.unit, row.name) || hasWords(name, amount.unit))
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

const isMeasured = (row: Row) =>
  [row.metric, row.spoons].some((side) => side && NOT_A_THING.has(canonicalUnitKey(side.unit)));
const sameWords = (a: string, b: string) => wordsOf(a).map(stem).join(' ') === wordsOf(b).map(stem).join(' ');
/** Every word of `part` is somewhere in `whole`; "or" and "and" don't count. */
function hasWords(whole: string, part: string): boolean {
  const words = wordsOf(whole).map(stem);
  const wanted = wordsOf(part).filter((word) => !JOINERS.has(word));
  return wanted.length > 0 && wanted.every((word) => words.includes(stem(word)));
}

/**
 * "1 lemon" + "lemon juice" and "1 juice of 1 lemon" + "lemon juice" both become "1 lemon, juice". Not when the
 * juice was measured too: the app writes "3 tbsp" before the name. Null when the row is something else.
 */
function takenFromFruit<T extends Row>(row: T): T | null {
  if (isMeasured(row)) return null;
  const head = headOf(row.name);
  const notes = row.name.trim().slice(head.length);
  const unit = row.unit.trim();
  const rowNotes = unit.slice(headOf(unit).length);
  const last = FRUIT_LAST.exec(headOf(unit));
  if (last && !rowNotes && row.quantity === 1 && (!last[2] || /^(1|one|una?|an?)$/i.test(last[2]))) {
    const isThat = hasWords(unit, head) && hasWords(head, last[3]);
    return isThat ? withoutUnit(row, `${last[3]}, ${last[1]}${notes}`) : null;
  }

  const fruit = headOf(unit);
  if (!fruit || TAKEN_FROM.test(fruit)) return null;
  const inName = FRUIT_LAST.exec(head);
  const count = inName?.[2]?.replace('½', '0.5');
  let taken: string | null = null;
  if (inName && sameWords(inName[3], fruit) && (!count || !/\d/.test(count) || Number(count) === row.quantity)) {
    taken = inName[1];
  } else {
    const words = head.split(/\s+/);
    const size = fruit.split(/\s+/).length;
    for (let i = 0; i + size < words.length && taken === null; i += 1) {
      const after = words.slice(i + size).join(' ');
      if (sameWords(words.slice(i, i + size).join(' '), fruit) && new RegExp(`^${TAKEN}(?=$|[^\\p{L}])`, 'iu').test(after)) {
        taken = [...words.slice(0, i), after].join(' ');
      }
    }
  }
  if (taken === null) return null;
  // Hebrew: "גרידת לימון" is "גרידה" on its own.
  taken = taken.replace(/(גריד|קליפ)ת(?=$|\s)/u, '$1ה');
  // "1 lemon, juiced" + "lemon juice"
  if (/^,\s*\p{L}+ed$/u.test(rowNotes)) return withoutUnit(row, unit + notes);
  return withoutUnit(row, `${fruit}, ${taken}${joinNotes(rowNotes, notes)}`);
}

/** The notes of the unit, then those of the name, unless the first already say the second. */
function joinNotes(unitNotes: string, nameNotes: string): string {
  const first = unitNotes.trim();
  // "leek (or 4 green onions)" + "leek, sliced (or green onions)": the alternative is said once.
  const other = /\s*\(or [^)]*\)$/i.exec(nameNotes)?.[0] ?? '';
  const said = first && (hasWords(first, nameNotes) ? nameNotes : other && hasWords(first, other) ? other : '');
  const second = nameNotes.slice(0, nameNotes.length - said.length).trim();
  return (first.startsWith('(') ? ' ' : '') + first + (second.startsWith('(') ? ' ' : '') + second;
}

/** A longer unit that has the name in it, or part of it: "medium onion" + "onion", "breasts (140g each)" + "chicken breasts". */
function withoutRepeatedPhrase<T extends Row>(row: T): T {
  const unit = row.unit.trim();
  const name = row.name.trim();
  const core = headOf(unit).replace(/^an?\s+/i, '');
  const unitNotes = unit.slice(headOf(unit).length);
  const head = headOf(name);
  const nameNotes = name.slice(head.length);
  const notes = joinNotes(unitNotes, nameNotes);
  if (!core) return row;

  // A real unit and then the name: "bunch of broccoli", "tablespoon olive oil or 1/4 cup broth".
  const [, lead, rest] = /^(\S+)\s+(?:of\s+)?(\p{L}.*)$/u.exec(core) ?? [];
  if (lead && isKnownCulinaryUnit(lead) && !SIZES.has(lead.toLowerCase())) {
    if (hasWords(rest, head)) return { ...row, unit: lead, name: rest + notes };
    // "שיני שום" + "שום כתוש": the name starts with the same word.
    const startsSame = isSameWord(wordsOf(rest)[0] ?? '', wordsOf(head)[0] ?? '');
    return hasWords(head, rest) && !unitNotes && startsSame ? { ...row, unit: lead } : row;
  }

  const isContainer = isKnownCulinaryUnit(core) && !isCountUnit(core);
  if (isContainer || NOT_A_THING.has(canonicalUnitKey(core))) {
    // "3 cloves (or 4)" + "garlic cloves, minced"
    return isContainer && nameHasUnit(core, head) ? { ...row, name: nameWithoutContainer(name, core) } : row;
  }
  if (TAKEN_FROM.test(head)) return row;
  const plain = core.split(/\s+/).filter((word) => !SIZES.has(word.toLowerCase()));
  // "onion, chopped" + "onion"; "white diced onion" + "white onion, diced"
  const inNotes = plain.length === 0 ? name : name.replace(/\([^)]*\)?/g, ' ');
  if (hasWords(inNotes, core)) {
    if (hasWords(name, unit)) return withoutUnit(row, name);
    // "breasts (1 lb)" + "boneless, skinless chicken breasts": the note goes after the word it is about.
    return withoutUnit(row, hasWords(head, core) ? head + notes : name + joinNotes(unitNotes, ''));
  }

  const sizes = core.split(/\s+/).filter((word) => SIZES.has(word.toLowerCase()));
  const extra = plain.filter((word) => !hasWords(inNotes, word));
  if (hasWords(core, head) && (!isMeasured(row) || extra.length === 0)) return withoutUnit(row, core + notes);
  if (plain.length === 0 || extra.length === plain.length) return row;
  if (extra.length === 0) return withoutUnit(row, `${sizes.join(' ')} ${head}${notes}`);
  // "320g sheets" + "pastry sheets"
  return extra.every((word) => /^\d/.test(word) || /^oz$/i.test(word)) && sizes.length === 0
    ? withoutUnit(row, `${head} (${extra.join(' ')})${notes}`)
    : row;
}
