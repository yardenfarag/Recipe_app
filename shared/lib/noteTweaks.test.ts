import { describe, expect, it } from 'vitest';

import { EMPTY_KITCHEN_PROFILE, kitchenInstruction, sanitizeKitchenProfile } from './kitchenProfile';
import { parseNoteTweaks, tweakKey, tweakToAsk, tweaksFor, withTweak } from './noteTweaks';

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
