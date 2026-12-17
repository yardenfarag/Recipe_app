import { describe, expect, it } from 'vitest';

import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from './kitchenProfile';
import { kitchenSettingChanges } from './settingChanges';

const base: KitchenProfile = { ...EMPTY_KITCHEN_PROFILE, diets: ['vegan'], defaultServings: 2 };

describe('kitchenSettingChanges', () => {
  it('logs nothing before the profile is loaded, or when nothing changed', () => {
    expect(kitchenSettingChanges(null, base)).toEqual([]);
    expect(kitchenSettingChanges(base, { ...base, diets: ['vegan'] })).toEqual([]);
  });

  it('names each change, with counts for what people type', () => {
    const after: KitchenProfile = {
      ...base,
      diets: ['vegan', 'gluten_free'],
      defaultServings: 4,
      dislikes: ['coriander', 'olives'],
      alwaysSwap: [{ from: 'butter', to: 'olive oil' }],
      autoApplyOnExtract: true,
    };
    expect(kitchenSettingChanges(base, after)).toEqual([
      { name: 'diets', value: 'gluten_free,vegan' },
      { name: 'servings', value: 4 },
      { name: 'avoid_list', value: 2 },
      { name: 'swaps', value: 1 },
      { name: 'auto_apply', value: true },
    ]);
  });

  it('ignores the order diets were picked in', () => {
    expect(kitchenSettingChanges({ ...base, diets: ['keto', 'halal'] }, { ...base, diets: ['halal', 'keto'] })).toEqual([]);
  });

  it('logs the pets by name, and nothing when only their order changed', () => {
    expect(kitchenSettingChanges(base, { ...base, pets: ['cat', 'dog'] })).toEqual([{ name: 'pets', value: 'dog,cat' }]);
    expect(kitchenSettingChanges({ ...base, pets: ['dog', 'cat'] }, { ...base, pets: ['cat', 'dog'] })).toEqual([]);
    expect(kitchenSettingChanges({ ...base, pets: ['dog'] }, { ...base, pets: undefined })).toEqual([{ name: 'pets', value: '' }]);
  });

  it('logs cleared servings as 0', () => {
    expect(kitchenSettingChanges(base, { ...base, defaultServings: undefined })).toEqual([{ name: 'servings', value: 0 }]);
  });
});
