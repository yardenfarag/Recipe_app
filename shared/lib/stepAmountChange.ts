/**
 * Puts one ingredient's new amount into the steps that quote the old one, so the list and the steps keep agreeing
 * (PIN-237). "Fry 3 cloves of garlic" becomes "Fry 2 cloves of garlic".
 *
 * It only rewrites an amount that is the whole listed amount of that ingredient. Anything else it finds next to the
 * ingredient (a part of it, a range, a number written as a word, a form it can't inflect) makes it give up: null, and
 * the caller has the steps rewritten another way. Giving up too often is fine; a wrong step is not.
 */
import { MEASURE_KEYS, NUMBER, parseNumber, stem, unitKey, wordFor } from './convertStepAmounts';
import {
  canonicalUnitKey,
  culinaryUnitSurfaceForms,
  isCountUnit,
  localizeCulinaryUnit,
  type CulinaryUnitLanguage,
} from './culinaryUnits';
import { formatQuantity } from './formatQuantity';
import { normalizeFoodText } from './avoidList';
import type { Ingredient, IngredientAmount, Instruction } from '../types/recipe';

/** How far after an amount to look for what it measures. */
const REACH = 48;

const set = (words: string) => new Set(words.split(' ').map(normalizeFoodText));

/** Words in a name that say nothing about which food it is. */
const GENERIC = set(
  'fresh dried large small medium big chopped minced ground whole ripe grated sliced diced peeled crushed finely roughly frozen hot cold warm of and or for the to ' +
    'טרי טרייה טריות טריים קצוץ קצוצה כתוש כתושה מגורר מגוררת גדול גדולה קטן קטנה של או ' +
    'fresco fresca frescos frescas picado picada picados picadas molido molida grande grandes pequeño pequeña rallado rallada de del la el y o ' +
    'свежий свежая свежие молотый молотая молотые рубленый крупный крупная большой большая маленький маленькая и или ' +
    'طازج طازجة مفروم مفرومة كبير كبيرة صغير صغيرة مطحون مطحونة من او',
);

/** Small words after an amount that doesn't say what it measures: "add 1 tbsp and stir". */
const FUNCTION_WORDS = set(
  'and then it them this that to for in into on at over with until while now more each at of the from ' +
    'ו את זה לתוך על עם עד ואז מתוך מה ' +
    'y luego a en con hasta para por cada más del de la el lo ' +
    'и затем потом в на с до из её его их для ' +
    'و ثم في على مع حتى من منه منها الى',
);

const NUMBER_WORDS = set(
  'one two three four five six seven eight nine ten twelve dozen half quarter third couple few several ' +
    'אחת אחד שתי שני שתיים שניים שלוש שלושה ארבע ארבעה חמש חמישה שש שישה שבע שמונה תשע עשר חצי רבע שליש כמה ' +
    'un una uno dos tres cuatro cinco seis siete ocho nueve diez medio media cuarto tercio varios varias ' +
    'один одна одну одного два две три четыре пять шесть семь восемь девять десять пол четверть треть полтора полторы пару несколько ' +
    'واحد واحدة اثنين اثنان اثنتين ثلاث ثلاثة اربع اربعة خمس خمسة ست ستة سبع سبعة ثماني ثمانية تسع عشر نصف ربع ثلث',
);
const ARTICLES = set('a an');

/** One unit with no number in front of it is an amount in these languages: "כף חמאה", "ложку масла", "ملعقتين". */
const ONE_UNIT = set(
  'כף כפית כוס שן קורט קמצוץ חופן צרור כפיים ' +
    'ложку ложка ложечку стакан зубчик щепотку щепотка горсть пучок ' +
    'ملعقة ملعقتين ملعقتان كوب كوبين كوبان فص فصين فصان رشة حفنة حزمة حبة حبتين',
);

/** After a number, these make it no amount of food. */
const NOT_AN_AMOUNT =
  /^\s*[-–]?\s*(?:[°º%×]|x\s*\d|(?:min|minute|hour|hr|sec|second|day|week|degree|inch|cm|mm|minuto|hora|segundo|d[ií]a|grado|time|vez|veces|batch|bowl|part|side)(?:s|es|utes)?(?!\p{L})|(?:דק|שעה|שעות|שעתיים|שניות|שנייה|ימים|מעלות|ס["״']מ|סנטימטר|פעמים)|(?:мин|час|сек|дн|градус|см|мм|раз)|(?:دقيق|دقائق|ساع|ثاني|ثوان|درج|سم|مرات|يوم|ايام|أيام))/iu;

type Sides = { listed: IngredientAmount; next: IngredientAmount }[];
type Word = { text: string; at: number; end: number };

function wordsOf(text: string, from = 0): Word[] {
  return [...text.matchAll(/[\p{L}\p{M}]+/gu)].map((match) => ({
    text: match[0],
    at: from + match.index,
    end: from + match.index + match[0].length,
  }));
}

/** The words that tell this ingredient from the others. */
function keyWords(name: string): string[] {
  const words = wordsOf(normalizeFoodText(name.split(/[,،(]/)[0] || name)).map((word) => stem(word.text));
  const telling = words.filter((word) => word.length >= 2 && !GENERIC.has(word));
  return telling.length > 0 ? telling : words;
}

/** The word, and without a Hebrew or Arabic prefix ("והשום", "الثوم"). */
function forms(word: string): string[] {
  const plain = stem(normalizeFoodText(word));
  if (/^[א-ת]/.test(plain)) {
    const out = [plain];
    for (let rest = plain; rest.length > 3 && /^[והבלמשכ]/.test(rest); ) out.push((rest = rest.slice(1)));
    return out;
  }
  const arabic = plain.match(/^(?:وال|بال|لل|ال|و|ب)(?=.{2})(.+)$/);
  return arabic && /^[ء-ي]/.test(plain) ? [plain, arabic[1]] : [plain];
}

/** 2: the same word. 1: the same word with another ending (Hebrew, Russian, Arabic). 0: another word. */
function likeness(word: string, key: string): number {
  let best = 0;
  for (const form of forms(word)) {
    if (form === key) return 2;
    if (/^[a-z]/.test(form)) continue;
    let common = 0;
    while (common < Math.min(form.length, key.length) && form[common] === key[common]) common += 1;
    const slack = /^[а-яё]/.test(form) ? 2 : 1;
    if (common >= 3 && common >= Math.min(form.length, key.length) - slack && Math.abs(form.length - key.length) <= 3) best = 1;
  }
  return best;
}

const hits = (word: string, keys: string[]) => Math.max(0, ...keys.map((key) => likeness(word, key)));

/** Which ingredient these words name first: its index, null for none, 'unsure' when two fit as well. */
function namedIn(words: Word[], keysOf: string[][]): number | null | 'unsure' {
  for (const [place, word] of words.entries()) {
    const scored = keysOf
      .map((keys, index) => ({
        index,
        here: hits(word.text, keys),
        total: words.slice(place, place + 4).reduce((sum, other) => sum + hits(other.text, keys), 0),
      }))
      .filter(({ here }) => here > 0)
      .sort((a, b) => b.total - a.total || b.here - a.here);
    if (scored.length === 0) continue;
    const tie = scored[1] && scored[1].total === scored[0].total && scored[1].here === scored[0].here;
    return tie ? 'unsure' : scored[0].index;
  }
  return null;
}

let unitAtStart: RegExp | null = null;
function unitAfter(text: string): { word: string; key: string; length: number } | null {
  if (!unitAtStart) {
    const alternation = culinaryUnitSurfaceForms()
      .filter(({ form, key }) => form && !isCountUnit(form) && (form.length >= 2 || key === 'g'))
      .map(({ form }) => form)
      .sort((a, b) => b.length - a.length)
      .map((form) =>
        form
          .replace(/[*+?^${}()|[\]\\]/g, '\\$&')
          .split(/[\s.]+/)
          .filter(Boolean)
          .join('\\.?\\s*'),
      )
      .join('|');
    unitAtStart = new RegExp(`^(\\s*)((?:${alternation})(?![\\p{L}\\p{M}])\\.?)`, 'iu');
  }
  const match = text.match(unitAtStart);
  return match ? { word: match[2], key: unitKey(match[2]), length: match[0].length } : null;
}

/** Which form of a noun follows the number, so a new number only goes in where the words after it still fit. */
function pluralClass(quantity: number, language: string): string {
  const whole = Number.isInteger(quantity);
  if (language === 'ru') {
    if (!whole) return 'fraction';
    const last = quantity % 10;
    const teen = quantity % 100 >= 11 && quantity % 100 <= 14;
    return last === 1 && !teen ? 'one' : last >= 2 && last <= 4 && !teen ? 'few' : 'many';
  }
  if (language === 'ar') return whole && quantity >= 3 && quantity <= 10 ? 'few' : quantity <= 1 ? 'one' : 'other';
  return quantity <= 1 ? 'one' : 'other';
}

/** The new amount as written in a step: "⅔", "135". */
function written(quantity: number, key: string): string {
  return ['g', 'kg', 'ml', 'liter'].includes(key) ? String(Math.round(quantity * 100) / 100) : formatQuantity(quantity, '', null);
}

/** The unit word for the new number, or null when it isn't safe to change it. */
function unitFor(word: string, key: string, before: number, after: number, language: CulinaryUnitLanguage): string | null {
  const plain = (unit: string) => unit.toLowerCase().replace(/[.\s]/g, '');
  const was = localizeCulinaryUnit(word, language, before);
  const now = localizeCulinaryUnit(word, language, after);
  if (pluralClass(before, language) === pluralClass(after, language) || (plain(was) === plain(now) && plain(was) === plain(word))) return word;
  if (plain(was) !== plain(word)) return null;
  // Words that agree with the unit would have to change too, except in English; next to a spoon or a cup there are none.
  return language === 'en' || (MEASURE_KEYS.has(key) && (language === 'es' || language === 'he')) ? now : null;
}

const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.02, b * 0.03);

type Edit = { from: number; to: number; text: string };

function changeText(
  text: string,
  keysOf: string[][],
  units: string[],
  index: number,
  sides: Sides,
  language: CulinaryUnitLanguage,
): string | null {
  const keys = keysOf[index];
  const all = wordsOf(text);
  const isTarget = (word: Word | undefined) => Boolean(word) && namedIn([word!], keysOf) === index;
  const mentioned = all.some((word) => hits(word.text, keys) > 0);
  const own = units[index];
  const counted = !MEASURE_KEYS.has(own);
  if (mentioned && /[٠-٩۰-۹]/.test(text)) return null;

  const edits: Edit[] = [];
  const numbers = new RegExp(`(?<![\\p{L}\\d.,/])(${NUMBER})(\\s*(?:[-–—]|to|or|עד|או|до|или|الى|إلى|او|أو)\\s*${NUMBER})?`, 'gu');
  const found = [...text.matchAll(numbers)];
  for (const [place, match] of found.entries()) {
    const end = match.index + match[0].length;
    const rest = text.slice(end);
    if (NOT_AN_AMOUNT.test(rest)) continue;
    const unit = unitAfter(rest);
    const start = end + (unit?.length ?? 0);
    const until = Math.min(start + REACH, found[place + 1]?.index ?? text.length);
    const segment = text.slice(start, until).split(/[.,;:()،؛\n]/u)[0];
    const after = wordsOf(segment, start);
    const named = namedIn(after, keysOf);

    const last = all.filter((word) => word.end <= match.index).pop();
    const gap = last ? text.slice(last.end, match.index) : '';
    const rightAfter = isTarget(last) && /^[\s(:,–—-]{1,3}$/.test(gap);
    const quantity = parseNumber(match[1]);

    let mine = named === index || (rightAfter && (named === null || /[(:–—]/.test(gap)));
    if (named === 'unsure') return null;
    if (!mine && named === null && unit) {
      const sameUnit = units.filter((other) => other === unit.key).length;
      if (!MEASURE_KEYS.has(unit.key) && unit.key === own && sameUnit === 1) mine = true;
      else {
        // "Add 1 tbsp and stir", or another thing, like water, that isn't in the list.
        const next = after.find((word) => !['of', 'de'].includes(word.text.toLowerCase()));
        const ofSomethingElse = next !== undefined && !FUNCTION_WORDS.has(normalizeFoodText(next.text));
        const same = sides.some(({ listed }) => unitKey(listed.unit) === unit.key && near(quantity, listed.quantity));
        if (same || (mentioned && !ofSomethingElse)) return null;
      }
    }
    if (!mine) continue;

    if (match[2]) return null;
    const unitInName = unit !== null && keys.some((key) => canonicalUnitKey(key) === unit.key);
    const side = sides.find(
      ({ listed }, at) =>
        near(quantity, listed.quantity) &&
        (unit === null ? at === 0 && counted : unitKey(listed.unit) === unit.key || (at === 0 && counted && unitInName)),
    );
    if (!side) return null;

    const next = side.next.quantity;
    edits.push({ from: match.index, to: match.index + match[1].length, text: written(next, unit?.key ?? '') });
    if (unit) {
      const word = unitFor(unit.word, unit.key, quantity, next, language);
      if (word === null) return null;
      if (word !== unit.word) edits.push({ from: start - unit.word.length, to: start, text: word });
    } else if (pluralClass(quantity, language) !== pluralClass(next, language)) {
      // "2 large onions" → "1 large onion", "2 garlic cloves" → "1 garlic clove". English only.
      const first = after.findIndex(isTarget);
      let noun = first;
      while (noun >= 0 && after[noun + 1] && hits(after[noun + 1].text, keys) > 0) noun += 1;
      if (language !== 'en' || first < 0 || first > 2) return null;
      edits.push({ from: after[noun].at, to: after[noun].end, text: wordFor(after[noun].text, quantity, next, true) });
    }
  }

  // Amounts written as words: "two cloves of garlic", "a clove of garlic", "כף חמאה".
  for (const [place, word] of all.entries()) {
    if (hits(word.text, keys) === 0) continue;
    const between = (a: Word, b: Word) => /[.,;:()،؛\n]/u.test(text.slice(a.end, b.at));
    for (let back = 1; back <= 4; back += 1) {
      const earlier = all[place - back];
      if (!earlier || between(earlier, word)) break;
      const plain = normalizeFoodText(earlier.text);
      const following = all[place - back + 1];
      const rest = text.slice(earlier.end);
      if (NUMBER_WORDS.has(plain) && !NOT_AN_AMOUNT.test(rest) && !/^\s+(?:of\s+)?the\s/i.test(rest) && !/^\s+(?:מה|ال)/.test(rest)) return null;
      if (ARTICLES.has(plain) && (following === word || unitAfter(rest))) return null;
      const noPrefix = /^[א-ת]/.test(plain) ? forms(earlier.text) : [plain];
      const numbered = found.some((match) => match.index < earlier.at && !/[.,;:()،؛\n]/u.test(text.slice(match.index + match[0].length, earlier.at)) && earlier.at - match.index < 24);
      if (back <= 3 && noPrefix.some((form) => ONE_UNIT.has(form)) && !numbered) return null;
    }
    for (const later of all.slice(place + 1, place + 3)) {
      if (between(word, later)) break;
      if (NUMBER_WORDS.has(normalizeFoodText(later.text)) && !NOT_AN_AMOUNT.test(text.slice(later.end)) && !/\bin\s+$/i.test(text.slice(word.end, later.at))) {
        return null;
      }
    }
  }

  return edits
    .sort((a, b) => b.from - a.from)
    .reduce((result, { from, to, text: put }) => result.slice(0, from) + put + result.slice(to), text);
}

/**
 * The steps once `ingredients[index]` becomes `next`, or null when they may quote its amount in a way this can't
 * rewrite. `language`: the one the steps are in.
 */
export function changeStepAmounts(
  instructions: Instruction[],
  ingredients: Ingredient[],
  index: number,
  next: Ingredient,
  language: CulinaryUnitLanguage,
): Instruction[] | null {
  const listed = ingredients[index];
  const sides: Sides = [{ listed: { quantity: listed.quantity, unit: listed.unit }, next: { quantity: next.quantity, unit: next.unit } }];
  if (listed.metric && next.metric) sides.push({ listed: listed.metric, next: next.metric });
  if (listed.spoons && next.spoons) sides.push({ listed: listed.spoons, next: next.spoons });
  const keysOf = ingredients.map((ingredient) => keyWords(ingredient.name));
  const units = ingredients.map((ingredient) => unitKey(ingredient.unit));

  const changed: Instruction[] = [];
  for (const step of instructions) {
    const text = changeText(step.text, keysOf, units, index, sides, language);
    if (text === null) return null;
    changed.push(text === step.text ? step : { ...step, text });
  }
  return changed;
}
