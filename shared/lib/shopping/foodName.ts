/**
 * Reads a name on the shopping list the way a shopper would (PIN-257, ADR 057): what to buy, without how to prepare
 * it, and whether two names are the same thing. Careful by design: only words on the lists in foods.ts are ever left
 * out, so "gluten-free", "canned" or "smoked" always stay and always keep two lines apart.
 */
import { canonicalUnitKey, isCountUnit } from '../culinaryUnits';
import { shoppingWords as wordsOf } from '../shoppingAisles';
import { CHOICE_WORDS, FOODS, FRESH_PREP_NOUNS, FRESH_PREP_WORDS, FRESH_WORDS, PREP_FILLERS, PREP_WORDS, SIZE_WORDS, TOMATO_WORDS, USE_STARTERS } from './foods';

const wordSet = (lists: string[]) => new Set(lists.flatMap((list) => list.split('|')).flatMap(wordsOf));
const PREP = wordSet(PREP_WORDS);
const FRESH_PREP = wordSet(FRESH_PREP_WORDS);
const FRESH_NOUNS = wordSet(FRESH_PREP_NOUNS);
const FILLERS = wordSet(PREP_FILLERS);
const STARTERS = wordSet(USE_STARTERS);
const SIZES = wordSet(SIZE_WORDS);
const FRESH = wordSet(FRESH_WORDS);
const TOMATOES = wordSet(TOMATO_WORDS);
const CHOICES = wordSet(CHOICE_WORDS);
/** "דק" in "בצל קצוץ דק". */
const MANNER = wordSet(['דק|גס|fino|fina|ناعم|ناعما|خشن']);

const FOOD_BY_NAME = new Map<string, string>();
for (const [id, food] of Object.entries(FOODS)) {
  for (const name of food.names.split('|')) FOOD_BY_NAME.set(wordsOf(name).join(' '), id);
}

/** A name that means black pepper next to a spoon or a pinch, and a vegetable next to a number. */
const PEPPERS = new Set(['pepper', 'פלפל', 'перец', 'فلفل'].map((name) => wordsOf(name).join(' ')));
const SPICE_UNITS = new Set(['tsp', 'teaspoon', 'tbsp', 'tablespoon', 'pinch', 'to taste', 'dash', 'grind']);
/** Bought cut up already: "chopped" is then part of what it is. */
const CONTAINERS = ['can', 'package', 'sachet', 'jar', 'tin', 'box', 'carton', 'bag', 'tube', 'bottle'];
/** "2 cans" of tomatoes or chickpeas are not the ones from the scales. */
const CANS = ['can', 'jar', 'tin'];

export type FoodAmount = { quantity: number | null; unit: string | null };

export type FoodName = {
  /** What to show: the name without the preparation. Never empty. */
  name: string;
  /** Two names with the same key are the same thing to buy. */
  key: string;
  /** The food in foods.ts, when it is one of them. */
  food: string | null;
  /** Which kinds it can be put together with by hand. */
  family: string | null;
  /** From a can or a jar. */
  canned: boolean;
  /** "3 garlic cloves": the number counts cloves. */
  cloves: boolean;
};

function foodOf(words: string[]): string | null {
  const exact = FOOD_BY_NAME.get(words.join(' '));
  if (exact) return exact;
  const withoutSize = words.filter((word) => !SIZES.has(word));
  const food = withoutSize.length < words.length ? FOOD_BY_NAME.get(withoutSize.join(' ')) : undefined;
  return food && FOODS[food].sized ? food : null;
}

/** The food without "fresh" in front: what "fresh parsley, chopped" is a form of. */
function freshFood(words: string[]): string | null {
  const food = foodOf(words) ?? foodOf(words.filter((word) => !FRESH.has(word)));
  return food && FOODS[food].fresh ? food : null;
}

const isPrep = (word: string, fresh: boolean) => PREP.has(word) || (fresh && FRESH_PREP.has(word));

/** Nothing but preparation: "cored, seeded", "cut into 2 cm cubes", "for serving". */
function onlyPrep(words: string[], fresh: boolean): boolean {
  return (
    words.some((word) => isPrep(word, fresh) || (fresh && FRESH_NOUNS.has(word))) &&
    words.every((word) => isPrep(word, fresh) || FILLERS.has(word) || (fresh && FRESH_NOUNS.has(word)) || /^\d+$/.test(word))
  );
}

/** Nothing but when or how much to use: fine to leave out even for a can. */
function onlyUse(words: string[]): boolean {
  return words.length > 0 && STARTERS.has(words[0]) && onlyPrep(words, false);
}

/** "parsley for garnish", "salt to taste": the end of a name that says what it's for. */
function withoutUse(text: string): string {
  const tokens = text.split(' ');
  for (let from = 1; from < tokens.length; from += 1) {
    if (STARTERS.has(wordsOf(tokens[from])[0] ?? '') && onlyUse(wordsOf(tokens.slice(from).join(' ')))) return tokens.slice(0, from).join(' ');
  }
  return text;
}

/** "finely chopped red onion", "cebolla picada": only when what is left is a food sold whole. */
function withoutPrepWords(text: string): string {
  const tokens = text.split(' ');
  const kept = tokens.filter((token) => {
    const words = wordsOf(token);
    return words.length === 0 || !words.every((word) => isPrep(word, true) || MANNER.has(word));
  });
  if (kept.length === 0 || kept.length === tokens.length || !freshFood(wordsOf(kept.join(' ')))) return text;
  return kept.join(' ');
}

const upperFirst = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

const PARENS = /\s*[([]([^()[\]]*)[)\]]/g;
/** A comma (not the one in "1,5"), or a dash with spaces around it. */
const SEPARATOR = /\s*(?:,(?!\d)|،|;)\s*|\s+[-–—]\s+/;

/** Whether the unit is one of these, also as "14 oz can". */
function unitIs(unit: string | null, kinds: string[]): boolean {
  if (!unit?.trim()) return false;
  return kinds.includes(canonicalUnitKey(unit)) || wordsOf(unit).some((word) => kinds.includes(word));
}

const isCount = (unit: string | null) => !unit?.trim() || isCountUnit(unit);

function shorten(full: string, amount: FoodAmount): string {
  const unit = canonicalUnitKey(amount.unit ?? '');
  const contained = unitIs(amount.unit, CONTAINERS);
  const [head] = full.replace(PARENS, '').split(SEPARATOR);
  const headWords = wordsOf(head);
  // "2 tomatoes, chopped" are fresh. "400 g tomatoes, chopped" may be a can, so the name stays as it is.
  const counted = amount.quantity != null && isCount(amount.unit);
  const maybeCanned = contained || (headWords.some((word) => TOMATOES.has(word)) && !counted);
  const tomato = counted && foodOf(headWords) === 'tomato';
  const vegetablePepper = PEPPERS.has(headWords.join(' ')) && !SPICE_UNITS.has(unit);
  const fresh = tomato || vegetablePepper || freshFood(headWords) !== null || withoutPrepWords(head) !== head;
  const drop = (part: string) => {
    const words = wordsOf(part);
    return onlyUse(words) || (!maybeCanned && onlyPrep(words, fresh));
  };

  const open = full.replace(PARENS, (whole, inside: string) => (inside.split(SEPARATOR).every(drop) ? '' : whole));
  // Commas inside what is left in brackets are not separators.
  const parts: string[] = [];
  let depth = 0;
  let rest = open;
  let part = '';
  while (rest) {
    const separator = depth === 0 ? rest.match(new RegExp(`^(?:${SEPARATOR.source})`)) : null;
    if (separator && separator[0]) {
      parts.push(part);
      part = '';
      rest = rest.slice(separator[0].length);
      continue;
    }
    if (rest[0] === '(' || rest[0] === '[') depth += 1;
    if (rest[0] === ')' || rest[0] === ']') depth = Math.max(0, depth - 1);
    part += rest[0];
    rest = rest.slice(1);
  }
  parts.push(part);

  const kept = parts.filter((one, index) => index === 0 || (one.trim() && !drop(one)));
  // Nothing to leave out: keep the writer's own punctuation.
  let name = kept.length === parts.length ? open : kept.join(full.includes('،') ? '، ' : ', ');
  name = name.trim();
  if (kept.length === 1) {
    name = withoutUse(name);
    if (!maybeCanned && !wordsOf(name).some((word) => CHOICES.has(word))) name = withoutPrepWords(name);
  }
  if (wordsOf(name).length === 0) return full;
  return /^\p{Lu}/u.test(full) ? upperFirst(name) : name;
}

const CLOVE_WORDS = wordSet(['clove|cloves|שן|שיני|diente|dientes|зубчик|зубчики|зубчика|зубчиков|فص|فصوص']);

const cache = new Map<string, FoodName>();

/** What a line on the list is. The amount helps: "1 pepper" is a vegetable, "1 tsp pepper" is a spice. */
export function readFoodName(written: string, amount: FoodAmount = { quantity: null, unit: null }): FoodName {
  const cacheKey = `${amount.quantity == null ? '' : 1}|${amount.unit ?? ''}|${written}`;
  const known = cache.get(cacheKey);
  if (known) return known;

  const full = written.trim().replace(/\s+/g, ' ');
  const name = shorten(full, amount);
  const words = wordsOf(name);
  // "Butter, unsalted" is unsalted butter.
  const [first, second, ...more] = name.split(SEPARATOR);
  let food = foodOf(words) ?? (second && more.length === 0 ? foodOf([...wordsOf(second), ...wordsOf(first)]) : null);
  if (PEPPERS.has(words.join(' ')) && SPICE_UNITS.has(canonicalUnitKey(amount.unit ?? ''))) food = 'pepper (spice)';
  const base = food ?? freshFood(words);
  const canned = unitIs(amount.unit, CANS);
  const read: FoodName = {
    name,
    key: (food ? `#${food}` : words.join(' ') || full.toLowerCase()) + (canned ? ' (can)' : ''),
    food,
    family: base ? (FOODS[base].family ?? base) : null,
    canned,
    cloves: food === 'garlic' && words.some((word) => CLOVE_WORDS.has(word)),
  };
  // A list has a few hundred names at most, but the app can stay open for weeks.
  if (cache.size > 2000) cache.clear();
  cache.set(cacheKey, read);
  return read;
}

/** Whether `loose` ("salt") may stand for `specific` ("fine sea salt"). */
export function isLooseFor(loose: string | null, specific: string | null): boolean {
  return loose !== null && specific !== null && (FOODS[loose]?.looseFor ?? []).includes(specific);
}
