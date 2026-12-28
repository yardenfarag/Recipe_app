/**
 * The conditions in what a cook types into their Library's search (PIN-118, ADR 053): "vegan", "without eggs", "no
 * bake", "under 30 minutes", in the five app languages. Search by meaning doesn't hear them ("a dessert without
 * baking" finds baked ones), so they are read here and checked against what the recipe says about itself: its time,
 * diets, appliances and ingredients. What is left of the words is what gets searched.
 *
 * A word this doesn't know stays in the text, so a missed condition is only a looser search. Nothing here is a promise
 * about allergies: like the avoid list, it can miss an ingredient.
 */

import type { ApplianceKey } from './appliances';
import { allergenFor, dislikeSuggestionFor, findAvoidMatches, isSeasoning, type SeasoningKey } from './avoidList';
import type { Recipe } from '../types/recipe';

export type SearchConditions = {
  /** What is left to look for once the conditions are taken out. Empty for "vegan under 30 minutes". */
  text: string;
  maxMinutes: number | null;
  /** Kitchen-profile diet keys. */
  diets: string[];
  /** Foods it must not have, as typed. */
  without: string[];
  noOven: boolean;
  /** Nothing is cooked at all. */
  noHeat: boolean;
};

const START = '(?<![\\p{L}\\p{N}])';
const END = '(?![\\p{L}\\p{N}])';
const regex = (body: string, flags = 'giu') => new RegExp(`${START}(?:${body})${END}`, flags);

// ---- time ----

const LEADS =
  "ready in|made in|under|less than|up to|within|max(?:imum)?(?: of)?|in|menos de|m[aá]ximo|hasta|en|" +
  'עד|פחות מ-?|תוך|ב-?|меньше(?: чем)?(?: за)?|менее(?: чем)?(?: за)?|не больше|до|за|أقل من|خلال|حتى|في';
const OVER = regex('(?:over|more than|at least|m[aá]s de|al menos|יותר מ-?|לפחות|больше|более|минимум|أكثر من|على الأقل)\\s*\\d+');
const MINUTES = "min(?:ute)?s?|minutos?|דקות|דקה|דק['׳]?|мин(?:ут[аыу]?)?|دقيقة|دقائق";
const HOURS = 'hours?|hrs?|horas?|שעות|час(?:а|ов)?|ساعات|ساعة';
const OR_LESS = '(?:\\s*(?:or less|or under|max|tops|o menos|או פחות|מקסימום|или меньше|максимум|أو أقل))?';
const HALF_HOUR = 'half an hour|half hour|media hora|חצי שעה|полчаса|получаса|نصف ساعة';
const AN_HOUR = 'an hour|one hour|una hora|שעה|часа?|ساعة';

const LEAD = `(?:(?:${LEADS})\\s*)`;
/** In the order they are tried; `minutes` turns the matched number into minutes. */
const TIMES: { pattern: RegExp; minutes: (value: number) => number }[] = [
  { pattern: regex(`${LEAD}*(\\d{1,3})\\s*[-־]?\\s*(?:${MINUTES})${OR_LESS}`), minutes: (n) => n },
  { pattern: regex(`${LEAD}*(\\d{1,2})\\s*[-־]?\\s*(?:${HOURS})${OR_LESS}`), minutes: (n) => n * 60 },
  { pattern: regex(`${LEAD}*(?:${HALF_HOUR})${OR_LESS}`), minutes: () => 30 },
  // "hour" alone is only a limit after a word that makes it one.
  { pattern: regex(`${LEAD}+(?:${AN_HOUR})${OR_LESS}`), minutes: () => 60 },
];

// ---- diets ----

const DIETS: [key: string, pattern: RegExp][] = [
  ['vegan', regex('vegan(?:s|[oa]s?)?|טבעוני(?:ת|ים|ות)?|веганск\\p{L}*|فيجن|فيغان|نباتي(?:ة)? صرف')],
  ['vegetarian', regex('vegetarian(?:s|[oa]s?)?|צמחוני(?:ת|ים|ות)?|вегетарианск\\p{L}*|نباتي(?:ة)?')],
  ['pescatarian', regex('pescatarian|pescetarian[oa]?s?|פסקטריאני(?:ת)?|пескетарианск\\p{L}*')],
  ['keto', regex('keto|cetog[eé]nic[oa]s?|קטו|קטוגני(?:ת|ים|ות)?|кето|كيتو')],
  ['paleo', regex('paleo|פליאו|палео|باليو')],
  // "Kosher salt" is an ingredient.
  ['kosher', regex('kosher(?!\\s+salt)|כשר(?:ה|ים|ות)?|кошерн\\p{L}*|كوشر')],
  ['halal', regex("halal|חלאל|халяльн\\p{L}*|халяль|حلال")],
  ['low_carb', regex('low(?:er)?[- ]carb|baj[oa]s? en (?:carbohidratos|carbos)|דל(?:ת|י|ות)? (?:ב)?פחמימות|низкоуглеводн\\p{L}*|قليل(?:ة)? الكربوهيدرات')],
  ['high_protein', regex('high[- ]protein|alt[oa]s? en prote[ií]nas?|עתיר(?:ת|י|ות)? (?:ב)?חלבון|высокобелков\\p{L}*|عالي(?:ة)? البروتين')],
];

// ---- without ----

const WITHOUT = 'without|with no|free (?:of|from)|no|sin|בלי|ללא|נטול(?:ת|י|ות)?|без|بدون|بلا|من غير';
const ARTICLE = '(?:(?:any|an|a|the|el|la|los|las)\\s+)?';
const NO_OVEN = regex(
  `(?:${WITHOUT})\\s+${ARTICLE}(?:oven|baking|horno|hornear|hornead[oa]s?|אפי?יה|אפיה|לאפות|(?:ה)?תנור|духовки|выпечки|выпекания|запекания|(?:ال)?فرن)|no[- ]bake|un-?baked`,
);
const NO_HEAT = regex(
  `(?:${WITHOUT})\\s+${ARTICLE}(?:cooking|cocinar|cocci[oó]n|בישול|לבשל|варки|готовки|طبخ|طهي)|no[- ]cook`,
);
const WITHOUT_FOOD = new RegExp(`${START}(?:${WITHOUT})\\s+${ARTICLE}(?=\\p{L})`, 'iu');
/** "Free-range eggs" and "guilt-free" aren't foods left out; the second is dropped by `isFood`. */
const FOOD_FREE = regex('(\\p{L}+)[\\s-]free(?!\\s+(?:of|from|range))', 'giu');

const SEASONINGS: SeasoningKey[] = ['salt', 'sugar'];
const seasoningOf = (food: string) => SEASONINGS.find((key) => isSeasoning(food, key)) ?? null;
const isFood = (word: string) => Boolean(allergenFor(word) ?? dislikeSuggestionFor(word) ?? seasoningOf(word));

/** "eggs or milk and quick" → the foods named one after another, and how much of the text they take. */
function readFoods(rest: string): { foods: string[]; length: number } {
  const foods: string[] = [];
  let at = 0;
  for (;;) {
    const words = /^\p{L}[\p{L}'’׳-]*(?:\s+\p{L}[\p{L}'’׳-]*){0,2}/u.exec(rest.slice(at))?.[0];
    if (!words) break;
    // The longest food it knows ("frutos secos", "soy sauce"), else the one word.
    const parts = words.split(/(\s+)/);
    let food = parts[0];
    for (const size of [5, 3]) {
      const longer = parts.slice(0, size).join('');
      if (parts.length >= size && isFood(longer)) {
        food = longer;
        break;
      }
    }
    foods.push(food);
    at += food.length;
    // "or" always goes on with the list. "and" may start something else, so what follows has to be a food.
    const or = /^\s*(?:,|\s(?:or|nor|ni|o|u|או|или|أو)\s)\s*(?=\p{L})/iu.exec(rest.slice(at));
    const and = /^\s+(?:(?:and|y|e|и|و)\s+|[וو](?=\p{L}{2}))(?=\p{L})/iu.exec(rest.slice(at));
    if (or) at += or[0].length;
    else if (and && isFood(/^\p{L}+/u.exec(rest.slice(at + and[0].length))?.[0] ?? '')) at += and[0].length;
    else break;
  }
  return { foods, length: at };
}

/** Reads what was typed. Cheap, but call it once per query and not once per recipe. */
export function readSearchConditions(query: string): SearchConditions {
  const read: SearchConditions = { text: '', maxMinutes: null, diets: [], without: [], noOven: false, noHeat: false };
  let text = query.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  const take = (pattern: RegExp, found: (match: RegExpExecArray) => boolean | void) => {
    text = text.replace(pattern, (...args) => {
      const match = args.filter((arg) => typeof arg === 'string') as unknown as RegExpExecArray;
      return found(match) === false ? args[0] : ' ';
    });
  };

  if (!new RegExp(OVER.source, 'iu').test(text)) {
    for (const { pattern, minutes } of TIMES) {
      if (read.maxMinutes !== null) break;
      take(pattern, (match) => {
        const limit = minutes(Number(match[1]));
        if (!(limit > 0)) return limit === 0 ? false : undefined;
        read.maxMinutes = Math.min(read.maxMinutes ?? limit, limit);
      });
    }
  }
  take(NO_OVEN, () => void (read.noOven = true));
  take(NO_HEAT, () => void (read.noHeat = true));
  take(FOOD_FREE, (match) => {
    if (!isFood(match[1])) return false;
    read.without.push(match[1]);
  });
  for (;;) {
    const match = WITHOUT_FOOD.exec(text);
    if (!match) break;
    const { foods, length } = readFoods(text.slice(match.index + match[0].length));
    if (foods.length === 0) break;
    read.without.push(...foods);
    text = `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length + length)}`;
  }
  for (const [key, pattern] of DIETS) take(pattern, () => void (read.diets.includes(key) || read.diets.push(key)));

  read.text = text
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;-]+|[\s,;-]+$/g, '')
    .trim();
  return read;
}

export function hasSearchConditions(read: SearchConditions): boolean {
  return read.maxMinutes !== null || read.diets.length > 0 || leavesSomethingOut(read);
}

/** "Without eggs", "no bake": conditions a recipe that merely mentions the word would break. */
export function leavesSomethingOut(read: SearchConditions): boolean {
  return read.without.length > 0 || read.noOven || read.noHeat;
}

const HEAT: ReadonlySet<ApplianceKey> = new Set<ApplianceKey>([
  'stovetop', 'oven', 'microwave', 'toaster', 'grill', 'air_fryer', 'deep_fryer', 'slow_cooker', 'pressure_cooker', 'rice_cooker',
]);

export type ConditionRecipe = Pick<Recipe, 'estimated_time_minutes' | 'diets' | 'appliances' | 'tags'> & {
  ingredients: { name: string }[];
};

/** Whether the recipe keeps every condition. One that was never checked for something only passes where noted. */
export function fitsSearchConditions(recipe: ConditionRecipe, read: SearchConditions): boolean {
  // No time estimate: it may take longer, so it isn't promised as quick (as in the "Under 30 min" filter).
  if (read.maxMinutes !== null && !(recipe.estimated_time_minutes != null && recipe.estimated_time_minutes <= read.maxMinutes)) {
    return false;
  }
  if (read.diets.length > 0) {
    // The diet check reads the ingredients, so it wins; the tags are for recipes it hasn't reached.
    const known = recipe.diets ?? (recipe.tags ?? []).map((tag) => tag.trim().toLowerCase().replace(/[\s-]+/g, '_'));
    if (!read.diets.every((diet) => known.includes(diet) || (diet === 'vegetarian' && known.includes('vegan')))) return false;
  }
  // A recipe whose appliances were never read passes: most old ones say nothing either way.
  const needed = (recipe.appliances ?? []).filter((item) => item.required).map((item) => item.key);
  if (read.noOven && needed.includes('oven')) return false;
  if (read.noHeat && needed.some((key) => HEAT.has(key))) return false;
  if (read.without.length > 0) {
    const names = recipe.ingredients.map((item) => item.name);
    const foods = read.without.filter((food) => !seasoningOf(food));
    if (findAvoidMatches(names, { allergies: [], otherAllergies: foods, dislikes: [] }).allergies.length > 0) return false;
    for (const food of read.without) {
      const seasoning = seasoningOf(food);
      if (seasoning && names.some((name) => isSeasoning(name, seasoning))) return false;
    }
  }
  return true;
}
