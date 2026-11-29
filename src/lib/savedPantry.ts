import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PantryItem } from '@shared/types/pantry';

const STORAGE_KEY = 'pinch:pantry';

type Saved = { userId: string; items: PantryItem[] };

/**
 * A copy of the last pantry read on this phone (PIN-195), so Tonight's pick knows what's at home on the first
 * Library visit without reading the pantry itself. Written whenever a screen reads or changes the pantry
 * (usePantry's cache); cleared on sign-out.
 */
export async function savePantryCopy(userId: string, items: PantryItem[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ userId, items } satisfies Saved));
}

/** This account's saved copy, or null. */
export async function readPantryCopy(userId: string): Promise<PantryItem[] | null> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Saved>;
    return value.userId === userId && Array.isArray(value.items) ? value.items : null;
  } catch {
    return null;
  }
}

export async function forgetPantryCopy(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
