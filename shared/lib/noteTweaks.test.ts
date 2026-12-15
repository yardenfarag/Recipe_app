import { describe, expect, it } from 'vitest';

import ar from '../i18n/locales/ar';
import en from '../i18n/locales/en';
import es from '../i18n/locales/es';
import he from '../i18n/locales/he';
import ru from '../i18n/locales/ru';
import { EMPTY_KITCHEN_PROFILE, MAX_TWEAKS, kitchenInstruction, sanitizeKitchenProfile } from './kitchenProfile';
import {
  TWEAK_CHIPS,
  parseNoteTweaks,
  toggleTweakChip,
  tweakChipIsBlocked,
  tweakChipIsOn,
  tweakFoodFor,
  tweakKey,
  tweakToAsk,
  tweaksFor,
  tweaksWithoutChip,
  withTweak,
  withoutRefusedTweaks,
  type TweakChip,
} from './noteTweaks';

const english = ['Garlic cloves', 'Fresh cilantro', 'Salt', 'Penne'];
const recipe = (id: string, cook_note: string, names = english) => ({
  id,
  cook_note,
  ingredients: names.map((name) => ({ name, quantity: 1, unit: '' })),
});

describe('parseNoteTweaks', () => {
  it.each([
    ['less garlic next time', [{ kind: 'less', food: 'garlic' }]],
    ['Way too much salt!', [{ kind: 'less', food: 'salt' }]],
    ['needs more salt, no cilantro', [{ kind: 'more', food: 'salt' }, { kind: 'without', food: 'cilantro' }]],
    ['Great. Go easy on the garlic', [{ kind: 'less', food: 'garlic' }]],
    ['half the garlic, double the salt', [{ kind: 'less', food: 'garlic', times: 0.5 }, { kind: 'more', food: 'salt', times: 2 }]],
  ])('reads "%s"', (note, expected) => {
    expect(parseNoteTweaks(note, english)).toEqual(expected);
  });

  it.each([
    ['פחות שום', 'שום כתוש', 'less'],
    ['בלי כוסברה בפעם הבאה', 'כוסברה טרייה', 'without'],
    ['menos ajo', 'Ajo picado', 'less'],
    ['más sal', 'Sal', 'more'],
    ['меньше чеснока', 'Чеснок', 'less'],
    ['بدون كزبرة', 'كزبرة طازجة', 'without'],
    ['ثوم أقل', 'ثوم', 'less'],
    ['el doble de ajo', 'Ajo', 'more'],
  ])('reads "%s"', (note, ingredient, kind) => {
    expect(parseNoteTweaks(note, [ingredient]).map((tweak) => tweak.kind)).toEqual([kind]);
  });

  it('ignores anything that is not an ingredient of the recipe', () => {
    for (const note of ['less time in the oven', 'no changes, perfect', 'more of this please', 'less sugar', '']) {
      expect(parseNoteTweaks(note, english)).toEqual([]);
    }
  });
});

describe('a wish turned around', () => {
  it.each([
    ['no more salt please', 'Salt'],
    ["doesn't need more salt", 'Salt'],
    ['לא צריך עוד מלח', 'מלח'],
    ['no hace falta más sal', 'Sal'],
    ['не нужно больше соли', 'Соль'],
    ['لا تحتاج مزيد من الملح', 'ملح'],
  ])('"%s" asks for nothing', (note, ingredient) => {
    expect(parseNoteTweaks(note, [ingredient])).toEqual([]);
  });
});

describe('tweakToAsk', () => {
  const now = recipe('b', 'less garlic');

  it('asks when a second recipe has the same note', () => {
    expect(tweakToAsk(now, [recipe('a', 'a bit less garlic'), now], EMPTY_KITCHEN_PROFILE)).toEqual({ kind: 'less', food: 'garlic' });
  });

  it('stays quiet the first time, after a no, and once it is settled', () => {
    const library = [recipe('a', 'less garlic'), now];
    expect(tweakToAsk(now, [now], EMPTY_KITCHEN_PROFILE)).toBeNull();
    expect(tweakToAsk(now, library, EMPTY_KITCHEN_PROFILE, [tweakKey({ kind: 'less', food: 'garlic' })])).toBeNull();
    expect(tweakToAsk(now, library, withTweak(EMPTY_KITCHEN_PROFILE, { kind: 'less', food: 'garlic' }))).toBeNull();
    expect(tweakToAsk(now, library, { ...EMPTY_KITCHEN_PROFILE, dislikes: ['garlic'] })).toBeNull();
  });
});

describe('withTweak', () => {
  it('keeps one tweak per food and tells the model about it', () => {
    let profile = withTweak(EMPTY_KITCHEN_PROFILE, { kind: 'less', food: 'garlic' });
    profile = withTweak(profile, { kind: 'more', food: 'garlic' });
    expect(profile.tweaks).toEqual([{ kind: 'more', food: 'garlic' }]);
    expect(kitchenInstruction(profile)).toBe('Use more garlic');
    expect(sanitizeKitchenProfile(profile).tweaks).toEqual(profile.tweaks);
    expect(tweaksFor(profile, ['Garlic powder', 'Salt'])).toHaveLength(1);
    expect(tweaksFor(profile, ['Salt'])).toEqual([]);
  });

  it('saves "without" as a dislike', () => {
    expect(withTweak(EMPTY_KITCHEN_PROFILE, { kind: 'without', food: 'cilantro' }).dislikes).toEqual(['cilantro']);
  });
});

describe('tweak chips', () => {
  const LOCALES = { en, he, es, ru, ar };
  /** As recipes write them, with the endings and the words around them. */
  const IN_RECIPES = {
    en: { garlic: ['Garlic cloves', 'minced garlic'], salt: ['Salt', 'Sea salt', 'salt and pepper'], sugar: ['Brown sugar', 'sugar'], chili: ['Chili flakes', 'red chilies, jalapeno'] },
    he: { garlic: ['שיני שום', 'שום כתוש'], salt: ['מלח', 'מלח גס', 'שמן ומלח'], sugar: ['סוכר חום', 'סוכר'], chili: ['פלפל חריף', 'צ׳ילי גרוס'] },
    es: { garlic: ['Dientes de ajo', 'Ajo picado'], salt: ['Sal', 'Sal marina'], sugar: ['Azúcar moreno', 'azúcar'], chili: ['Guindilla', 'Pimentón picante'] },
    ru: { garlic: ['Чеснок', 'зубчик чеснока'], salt: ['Соль', 'щепотка соли', 'Морская соль'], sugar: ['Сахар', 'сахара', 'Сахарная пудра'], chili: ['Хлопья чили', 'Острый перец'] },
    ar: { garlic: ['فصوص ثوم', 'الثوم المهروس'], salt: ['ملح', 'الملح'], sugar: ['سكر بني', 'السكر'], chili: ['رقائق فلفل حار', 'شطة'] },
  } as const;
  type Language = keyof typeof LOCALES;
  const LANGUAGES = Object.keys(LOCALES) as Language[];
  const pick = (chip: TweakChip, language: Language, from = EMPTY_KITCHEN_PROFILE) =>
    toggleTweakChip(from, chip, LOCALES[language].avoid.tweakFoods[chip.food]);

  it('knows the name every language saves a chip under', () => {
    for (const language of LANGUAGES) {
      for (const [key, name] of Object.entries(LOCALES[language].avoid.tweakFoods)) expect(tweakFoodFor(name), `${language} ${name}`).toBe(key);
    }
  });

  it.each(LANGUAGES)('picked in %s, is found in recipes in every language', (language) => {
    for (const chip of TWEAK_CHIPS) {
      // As it comes back from the account.
      const saved = sanitizeKitchenProfile(pick(chip, language));
      for (const recipeLanguage of LANGUAGES) {
        for (const name of IN_RECIPES[recipeLanguage][chip.food]) {
          expect(tweaksFor(saved, [name]), `${chip.food} in ${language}, ${name}`).toHaveLength(1);
        }
      }
    }
  });

  it('is not found in things that only sound like it', () => {
    const salt = pick({ kind: 'less', food: 'salt' }, 'en');
    const sugar = pick({ kind: 'less', food: 'sugar' }, 'en');
    expect(tweaksFor(salt, ['Unsalted butter', 'Salt cod', 'Salt-free stock', 'Salsa', 'מלח לימון', 'Солёные огурцы'])).toEqual([]);
    expect(tweaksFor(sugar, ['Sugar snap peas', 'Sugar-free syrup', 'סוכריות', 'Сахарозаменитель'])).toEqual([]);
  });

  it('stays on after the app language changes', () => {
    const profile = pick({ kind: 'less', food: 'salt' }, 'he');
    expect(TWEAK_CHIPS.filter((chip) => tweakChipIsOn(profile, chip))).toEqual([{ kind: 'less', food: 'salt' }]);
    expect(tweaksWithoutChip(profile)).toEqual([]);
    // Turned off in another language than it was picked in.
    expect(pick({ kind: 'less', food: 'salt' }, 'es', profile).tweaks).toEqual([]);
  });

  it('never has more and less of one food on at once', () => {
    let profile = pick({ kind: 'less', food: 'garlic' }, 'he');
    profile = pick({ kind: 'more', food: 'garlic' }, 'en', profile);
    expect(profile.tweaks).toEqual([{ kind: 'more', food: 'garlic' }]);
  });

  it('shows one learned from a note as its chip, and lists the others', () => {
    const profile = { ...EMPTY_KITCHEN_PROFILE, tweaks: [{ kind: 'less' as const, food: 'чеснока' }, { kind: 'more' as const, food: 'lemon' }] };
    expect(tweakChipIsOn(profile, { kind: 'less', food: 'garlic' })).toBe(true);
    expect(tweaksWithoutChip(profile)).toEqual([{ kind: 'more', food: 'lemon' }]);
  });

  it('can’t be turned on for a food they avoid, and goes when it is put on the avoid list', () => {
    const more: TweakChip = { kind: 'more', food: 'garlic' };
    expect(tweakChipIsBlocked({ ...EMPTY_KITCHEN_PROFILE, dislikes: ['שום'] }, more)).toBe(true);
    expect(tweakChipIsBlocked({ ...EMPTY_KITCHEN_PROFILE, otherAllergies: ['Garlic'] }, more)).toBe(true);
    expect(tweakChipIsBlocked({ ...EMPTY_KITCHEN_PROFILE, dislikes: ['Olives'] }, more)).toBe(false);
    const both = pick({ kind: 'less', food: 'salt' }, 'en', pick(more, 'en'));
    expect(withoutRefusedTweaks({ ...both, dislikes: ['Garlic'] }).tweaks).toEqual([{ kind: 'less', food: 'salt' }]);
    expect(withoutRefusedTweaks(both)).toBe(both);
  });

  it('doesn’t push out a learned one when the list is full', () => {
    const tweaks = Array.from({ length: MAX_TWEAKS }, (_, index) => ({ kind: 'more' as const, food: `${'abcdefgh'[index]}food` }));
    const full = { ...EMPTY_KITCHEN_PROFILE, tweaks };
    const chip: TweakChip = { kind: 'less', food: 'salt' };
    expect(tweakChipIsBlocked(full, chip)).toBe(true);
    expect(pick(chip, 'en', full)).toBe(full);
    // Swapping more for less of the same food needs no room.
    const withGarlic = { ...full, tweaks: [...tweaks.slice(1), { kind: 'more' as const, food: 'garlic' }] };
    expect(tweakChipIsBlocked(withGarlic, { kind: 'less', food: 'garlic' })).toBe(false);
  });
});
