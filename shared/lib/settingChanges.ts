/**
 * The settings the apps log when someone saves a choice (interaction_events kind 'setting'), and how a kitchen
 * profile change splits into them. The admin flow (userFlow.ts `settingText`) words each one.
 *
 * Values are fixed ids, numbers or switches. Never log what someone typed: the avoid list and swaps log a count.
 */
import type { KitchenProfile } from './kitchenProfile';
import { cleanPets } from './pets';

export type SettingName =
  | 'avatar'
  | 'theme'
  | 'theme_pack'
  | 'language'
  | 'measurement'
  | 'units'
  | 'diets'
  | 'servings'
  | 'avoid_list'
  | 'tweaks'
  | 'pets'
  | 'swaps'
  | 'pantry_staples'
  | 'auto_apply'
  | 'contribute_to_hub'
  | 'emails'
  | 'push'
  | 'haptics'
  | 'appliances'
  | 'household_name';

export type SettingValue = string | number | boolean;

export type SettingChange = { name: SettingName; value?: SettingValue };

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

function avoidCount(profile: KitchenProfile): number {
  return profile.allergies.length + profile.otherAllergies.length + profile.dislikes.length;
}

/**
 * What changed between two kitchen profiles, as settings. With no `before` (not loaded yet) nothing is logged,
 * so loading a profile never reads as a change.
 */
export function kitchenSettingChanges(before: KitchenProfile | null | undefined, after: KitchenProfile): SettingChange[] {
  if (!before) return [];
  const changes: SettingChange[] = [];
  if (!sameList([...before.diets].sort(), [...after.diets].sort())) changes.push({ name: 'diets', value: [...after.diets].sort().join(',') });
  if (before.defaultServings !== after.defaultServings) changes.push({ name: 'servings', value: after.defaultServings ?? 0 });
  const avoid = avoidCount(after);
  if (
    !sameList(before.allergies, after.allergies) ||
    !sameList(before.otherAllergies, after.otherAllergies) ||
    !sameList(before.dislikes, after.dislikes)
  ) {
    changes.push({ name: 'avoid_list', value: avoid });
  }
  if (before.alwaysSwap.length !== after.alwaysSwap.length || JSON.stringify(before.alwaysSwap) !== JSON.stringify(after.alwaysSwap)) {
    changes.push({ name: 'swaps', value: after.alwaysSwap.length });
  }
  if (JSON.stringify(before.tweaks ?? []) !== JSON.stringify(after.tweaks ?? [])) {
    changes.push({ name: 'tweaks', value: after.tweaks?.length ?? 0 });
  }
  const pets = cleanPets(after.pets);
  if (!sameList(cleanPets(before.pets), pets)) changes.push({ name: 'pets', value: pets.join(',') });
  if (!sameList(before.pantryStaples, after.pantryStaples)) changes.push({ name: 'pantry_staples', value: after.pantryStaples.length });
  if (before.autoApplyOnExtract !== after.autoApplyOnExtract) changes.push({ name: 'auto_apply', value: after.autoApplyOnExtract });
  return changes;
}
