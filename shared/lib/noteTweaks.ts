/**
 * What a cook always changes ("less garlic"): picked from a few chips in onboarding and Settings, or learned from their
 * notes.
 *
 * Learning from the notes: "Less garlic next time" on two different recipes is a habit, so Pinch asks once
 * whether to always do it. Nothing is remembered without a yes.
 *
 * Reads notes in the five app languages with word lists, on the device. It only counts a food the recipe really has,
 * so "less time in the oven" is never mistaken for one. It can miss a note; then nothing is asked.
 */
import { MAX_DISLIKES, cleanAvoidItem, findAvoidMatches, isSeasoning, normalizeFoodText } from './avoidList';
import { MAX_TWEAKS, type KitchenProfile, type KitchenTweak } from './kitchenProfile';
import type { Recipe } from '../types/recipe';

export type NoteTweak = {
  kind: KitchenTweak['kind'] | 'without';
  food: string;
  /** How many times as much, when the note says it: "half the garlic" is 0.5. */
  times?: number;
};

type Kind = NoteTweak['kind'];

/** Longer phrases first: "too much" means less, "not enough" means more. Written as normalizeFoodText leaves them. */
const MARKERS: { kind: Kind; phrases: string[]; times?: number }[] = [
  { kind: 'less', times: 0.5, phrases: ['half the', 'half as much', 'half as many', 'חצי מה', 'la mitad de', 'вдвое меньше', 'نصف كميه'] },
  { kind: 'more', times: 2, phrases: ['double the', 'double', 'twice the', 'twice as much', 'twice as many', 'כפול', 'el doble de', 'вдвое больше', 'ضعف كميه'] },
  { kind: 'less', phrases: ['too much', 'too many', 'a lot less', 'go easy on', 'easy on', 'cut down on', 'cut back on', 'reduce', 'less', 'fewer'] },
  { kind: 'more', phrases: ['not enough', 'a lot more', 'needs more', 'extra', 'add more', 'more'] },
  { kind: 'without', phrases: ['leave out', 'left out', 'skip', 'omit', 'without', 'no'] },
  { kind: 'less', phrases: ['יותר מדי', 'פחות', 'להפחית'] },
  { kind: 'more', phrases: ['לא מספיק', 'עוד', 'יותר', 'להוסיף'] },
  { kind: 'without', phrases: ['בלי', 'ללא', 'לוותר על'] },
  { kind: 'less', phrases: ['demasiado', 'demasiada', 'demasiados', 'demasiadas', 'menos', 'reducir'] },
  { kind: 'more', phrases: ['falta', 'faltaba', 'mas', 'anadir'] },
  { kind: 'without', phrases: ['sin', 'quitar'] },
  { kind: 'less', phrases: ['слишком много', 'поменьше', 'меньше'] },
  { kind: 'more', phrases: ['не хватает', 'не хватило', 'побольше', 'больше', 'добавить'] },
  { kind: 'without', phrases: ['без', 'не класть'] },
  { kind: 'less', phrases: ['كثير من', 'اقل', 'أقل', 'قلل', 'تقليل'] },
  { kind: 'more', phrases: ['المزيد من', 'مزيد من', 'اكثر', 'أكثر', 'زيادة', 'زود'] },
  { kind: 'without', phrases: ['من غير', 'بدون', 'بلا'] },
];

const BY_LENGTH = MARKERS.flatMap(({ kind, times, phrases }) =>
  phrases.map((phrase) => ({ kind, times, words: normalizeFoodText(phrase).split(' ') })),
).sort((a, b) => b.words.length - a.words.length);

/** Between the marker and the food: "less of the garlic". */
const FILLERS = new Set(['of', 'the', 'a', 'on', 'de', 'del', 'la', 'el', 'los', 'las', 'את', 'של', 'من']);
/** Arabic says the food first: "ثوم أقل". */
const AFTER_FOOD = new Set(['اقل', 'اكثر']);
/** "No more salt", "doesn't need more salt": not a wish for more. */
const NEGATORS = new Set(['no', 'not', 'don', 'dont', 'didn', 'didnt', 'doesn', 'doesnt', 'never', 'לא', 'אין', 'не', 'нет', 'لا', 'لم', 'ما', 'مش']);
const BETWEEN_NEGATOR = new Set(['t', 'need', 'needs', 'needed', 'use', 'put', 'want', 'צריך', 'צריכים', 'לשים', 'hace', 'falta', 'necesita', 'poner', 'нужно', 'надо', 'класть', 'يحتاج', 'تحتاج', 'داعي']);
/** A food is at most this many words: "red pepper flakes". */
const MAX_FOOD_WORDS = 3;

/**
 * The foods the chips are about, with the names they are saved under in each language (the locale files'
 * `avoid.tweakFoods`) and as notes write them. A food saved in one language is found in recipes in any of the five.
 */
const TWEAK_FOOD_NAMES = {
  garlic: ['garlic', 'שום', 'ajo', 'чеснок', 'чеснока', 'ثوم'],
  salt: ['salt', 'מלח', 'sal', 'соль', 'соли', 'ملح'],
  sugar: ['sugar', 'סוכר', 'azúcar', 'сахар', 'сахара', 'سكر'],
  chili: ['chili', 'חריף', 'picante', 'чили', 'فلفل حار'],
};
export type TweakFoodKey = keyof typeof TWEAK_FOOD_NAMES;

const TWEAK_FOOD_BY_NAME = new Map(
  (Object.keys(TWEAK_FOOD_NAMES) as TweakFoodKey[]).flatMap((key) =>
    TWEAK_FOOD_NAMES[key].map((name) => [normalizeFoodText(name), key] as const),
  ),
);

/** The chip food a saved tweak is about, whatever language it was saved in. Null for any other food. */
export function tweakFoodFor(food: string): TweakFoodKey | null {
  return TWEAK_FOOD_BY_NAME.get(normalizeFoodText(food)) ?? null;
}

/** Whether one of these ingredient names is this food. Common foods match in any of the five languages. */
export function ingredientHas(names: string[], food: string): boolean {
  const key = tweakFoodFor(food);
  if (key === 'salt' || key === 'sugar') return names.some((name) => isSeasoning(name, key));
  return findAvoidMatches(names, { allergies: [], otherAllergies: [], dislikes: [food] }).dislikes.length > 0;
}

/** The same food, forgiving plurals, word endings and, for common foods, the language it was written in. */
export function sameFood(a: string, b: string): boolean {
  return normalizeFoodText(a) === normalizeFoodText(b) || ingredientHas([a], b) || ingredientHas([b], a);
}

/** Whether the word before a marker turns it around ("no more salt"). */
function negated(words: string[], at: number): boolean {
  let before = at - 1;
  while (before >= 0 && BETWEEN_NEGATOR.has(words[before])) before -= 1;
  return before >= 0 && NEGATORS.has(words[before]);
}

/** "less garlic", "no cilantro" in one note. `ingredients`: the recipe's names; a food outside them is ignored. */
export function parseNoteTweaks(note: string | null | undefined, ingredients: string[]): NoteTweak[] {
  if (!note?.trim() || ingredients.length === 0) return [];
  const found: NoteTweak[] = [];
  for (const clause of note.split(/[.,;:!?\n()&+]|\s[-–—]\s/u)) {
    const words = normalizeFoodText(clause).split(' ').filter(Boolean);
    const add = (marker: { kind: Kind; times?: number }, from: number, to: number): boolean => {
      const food = cleanAvoidItem(words.slice(from, to).join(' '));
      if (food.length < 2 || !ingredientHas(ingredients, food)) return false;
      if (!found.some((tweak) => sameFood(tweak.food, food))) {
        found.push({ kind: marker.kind, food, ...(marker.times ? { times: marker.times } : {}) });
      }
      return true;
    };
    for (let at = 0; at < words.length; at += 1) {
      const marker = BY_LENGTH.find(({ words: phrase }) => phrase.every((word, i) => words[at + i] === word));
      if (!marker || negated(words, at)) continue;
      let start = at + marker.words.length;
      while (start < words.length && FILLERS.has(words[start])) start += 1;
      let length = Math.min(MAX_FOOD_WORDS, words.length - start);
      while (length > 0 && !add(marker, start, start + length)) length -= 1;
      if (length === 0 && AFTER_FOOD.has(words[at])) {
        for (let back = Math.min(MAX_FOOD_WORDS, at); back > 0 && !add(marker, at - back, at); back -= 1);
      }
      at = start - 1;
    }
  }
  return found;
}

/** What a declined question is remembered by. */
export function tweakKey(tweak: NoteTweak): string {
  return `${tweak.kind}:${normalizeFoodText(tweak.food)}`;
}

/** Already in the kitchen settings, or with no room left for it. */
function settled(tweak: NoteTweak, profile: KitchenProfile): boolean {
  if (profile.dislikes.some((item) => sameFood(item, tweak.food))) return true;
  if (tweak.kind === 'without') return profile.dislikes.length >= MAX_DISLIKES;
  const tweaks = profile.tweaks ?? [];
  const same = tweaks.find((item) => sameFood(item.food, tweak.food));
  return same ? same.kind === tweak.kind : tweaks.length >= MAX_TWEAKS;
}

type Noted = Pick<Recipe, 'id' | 'cook_note' | 'ingredients'>;

/**
 * The tweak to ask about after a note is saved: one the note makes, that the note of at least one other recipe makes
 * too. Null when there is nothing new to ask.
 */
export function tweakToAsk(noted: Noted, library: Noted[], profile: KitchenProfile, declined: string[] = []): NoteTweak | null {
  const names = (recipe: Noted) => recipe.ingredients.map((ingredient) => ingredient.name);
  for (const tweak of parseNoteTweaks(noted.cook_note, names(noted))) {
    if (declined.includes(tweakKey(tweak)) || settled(tweak, profile)) continue;
    const again = library.some(
      (recipe) =>
        recipe.id !== noted.id &&
        parseNoteTweaks(recipe.cook_note, names(recipe)).some((other) => other.kind === tweak.kind && sameFood(other.food, tweak.food)),
    );
    if (again) return tweak;
  }
  return null;
}

/** The kitchen settings once the cook said yes. "Never" is a dislike, which every recipe already watches for. */
export function withTweak(profile: KitchenProfile, tweak: NoteTweak): KitchenProfile {
  if (tweak.kind === 'without') {
    return withoutRefusedTweaks({ ...profile, dislikes: [...profile.dislikes, tweak.food].slice(0, MAX_DISLIKES) });
  }
  const others = (profile.tweaks ?? []).filter((item) => !sameFood(item.food, tweak.food));
  return { ...profile, tweaks: [...others, { kind: tweak.kind, food: tweak.food }].slice(-MAX_TWEAKS) };
}

/** On their avoid list: "more garlic" makes no sense for someone who eats none. */
function isRefused(profile: KitchenProfile, food: string): boolean {
  const { allergies, dislikes } = findAvoidMatches([food], profile);
  return (
    allergies.length > 0 ||
    dislikes.length > 0 ||
    [...profile.dislikes, ...profile.otherAllergies].some((item) => sameFood(item, food))
  );
}

/** The profile after its avoid list changed: a tweak about a food that is now on it goes. */
export function withoutRefusedTweaks(profile: KitchenProfile): KitchenProfile {
  const tweaks = profile.tweaks?.filter((tweak) => !isRefused(profile, tweak.food));
  return tweaks && tweaks.length !== profile.tweaks?.length ? { ...profile, tweaks } : profile;
}

export type TweakChip = { kind: KitchenTweak['kind']; food: TweakFoodKey };

/** "Anything you always change?", as one-tap chips. */
export const TWEAK_CHIPS: readonly TweakChip[] = [
  { kind: 'more', food: 'garlic' },
  { kind: 'less', food: 'garlic' },
  { kind: 'less', food: 'salt' },
  { kind: 'less', food: 'sugar' },
  { kind: 'more', food: 'chili' },
  { kind: 'less', food: 'chili' },
];

const isChip = (tweak: KitchenTweak, chip: TweakChip) => tweak.kind === chip.kind && tweakFoodFor(tweak.food) === chip.food;

export function tweakChipIsOn(profile: KitchenProfile, chip: TweakChip): boolean {
  return (profile.tweaks ?? []).some((tweak) => isChip(tweak, chip));
}

/** Off, and can't be turned on: the food is on their avoid list, or there is no room for another. */
export function tweakChipIsBlocked(profile: KitchenProfile, chip: TweakChip): boolean {
  if (tweakChipIsOn(profile, chip)) return false;
  const tweaks = profile.tweaks ?? [];
  return isRefused(profile, chip.food) || (tweaks.length >= MAX_TWEAKS && !tweaks.some((tweak) => sameFood(tweak.food, chip.food)));
}

/** On or off. `food` is the chip's food in the app language. "More garlic" takes the place of "less garlic". */
export function toggleTweakChip(profile: KitchenProfile, chip: TweakChip, food: string): KitchenProfile {
  if (tweakChipIsOn(profile, chip)) return { ...profile, tweaks: profile.tweaks?.filter((tweak) => !isChip(tweak, chip)) };
  return tweakChipIsBlocked(profile, chip) ? profile : withTweak(profile, { kind: chip.kind, food });
}

/** The remembered tweaks no chip stands for, learned from notes: listed, each with a way to forget it. */
export function tweaksWithoutChip(profile: KitchenProfile): KitchenTweak[] {
  return (profile.tweaks ?? []).filter((tweak) => !TWEAK_CHIPS.some((chip) => isChip(tweak, chip)));
}

/** The remembered tweaks that this recipe's ingredients call for. */
export function tweaksFor(profile: Pick<KitchenProfile, 'tweaks'>, ingredients: string[]): KitchenTweak[] {
  return (profile.tweaks ?? []).filter((tweak) => ingredientHas(ingredients, tweak.food));
}
