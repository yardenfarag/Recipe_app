import AsyncStorage from '@react-native-async-storage/async-storage';

import { sanitizeKitchenProfile, type KitchenProfile } from '@shared/lib/kitchenProfile';

const STORAGE_KEY = 'pinch:saved-kitchen';

type Saved = { userId: string; profile: KitchenProfile };

/**
 * A copy of the signed-in cook's last answers on this phone (PIN-266), so a recipe opened offline is still checked for
 * their allergies. For showing only: never save over the account from it. Written whenever the answers are read or
 * saved (useKitchenProfile); cleared on sign-out. A guest's answers are on the phone already (kitchenProfile.ts).
 */
export async function saveKitchenCopy(userId: string, profile: KitchenProfile): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ userId, profile } satisfies Saved));
}

/** This account's copy, or null. */
export async function readKitchenCopy(userId: string): Promise<KitchenProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const value = raw ? (JSON.parse(raw) as Partial<Saved>) : null;
    return value?.userId === userId && value.profile ? sanitizeKitchenProfile(value.profile) : null;
  } catch {
    return null;
  }
}

export async function forgetKitchenCopy(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
