/**
 * What Pinchat knows about the cook (PIN-245, ADR 046): allergies and foods to avoid, diets, pets, appliances, and the
 * units their app shows. Nothing else: no pantry, no other recipes, no name.
 *
 * The allergies come from `profiles.kitchen`, read with the service client by the signed-in cook's own id. The
 * appliances and units are in the account's `user_metadata`, which the cook's own app can write, so every value is
 * checked against a fixed list and anything else is dropped: none of it reaches a prompt as free text.
 */
import type { Db } from '../core/supabaseAdmin.ts';
import { askKitchenFrom } from '../recipes/askKitchen.ts';
import { isApplianceKey } from '../recipes/enrich/appliances.ts';
import type { AvoidList } from '../recipes/remixAvoidList.ts';
import { PET_KEYS, type PetKey } from '../recipes/remixPetFoods.ts';

export type ChatKitchen = {
  avoid: AvoidList;
  diets: string[];
  pets: PetKey[];
  /** Null: the cook never said what they own. */
  appliances: { owned: string[]; notOwned: string[] } | null;
  /** Null: no pick; the app language's default shows. */
  units: 'metric' | 'us' | null;
};

const MAX_APPLIANCES = 60;

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

function applianceList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isApplianceKey))].slice(0, MAX_APPLIANCES);
}

/** The checked parts of a stored kitchen profile and of the account's metadata. */
export function chatKitchenFrom(kitchen: unknown, userMetadata: unknown): ChatKitchen {
  const { avoid, diets } = askKitchenFrom(kitchen);
  const profile = record(kitchen);
  const metadata = record(userMetadata);
  const stored = record(metadata.appliances);
  const prefs = record(metadata.prefs);
  return {
    avoid,
    diets,
    pets: Array.isArray(profile.pets) ? PET_KEYS.filter((pet) => (profile.pets as unknown[]).includes(pet)) : [],
    appliances: Array.isArray(stored.owned)
      ? { owned: applianceList(stored.owned), notOwned: applianceList(stored.notOwned) }
      : null,
    units: prefs.units === 'metric' || prefs.units === 'us' ? prefs.units : null,
  };
}

/**
 * The cook's kitchen for a question. Throws when the profile can't be read: an answer written without the cook's
 * allergies is worse than a "try again" that doesn't count.
 */
export async function loadChatKitchen(admin: Db, user: { id: string; user_metadata?: unknown }): Promise<ChatKitchen> {
  const { data, error } = await admin.from('profiles').select('kitchen').eq('id', user.id).maybeSingle();
  if (error) throw new Error(`kitchen profile read failed: ${error.message}`);
  return chatKitchenFrom((data as { kitchen?: unknown } | null)?.kitchen, user.user_metadata);
}
