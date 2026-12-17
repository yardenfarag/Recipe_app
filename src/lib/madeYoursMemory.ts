import AsyncStorage from '@react-native-async-storage/async-storage';

import { withNoteAnswer } from '@shared/lib/noteUpdate';
import type { PetKey } from '@shared/lib/petFoods';

/** Answers to small questions about "Made yours", kept on this phone per account, so none is asked twice. */
const inviteKey = (userId: string) => `pinch:made-yours:invite-closed:${userId}`;
const declinedKey = (userId: string) => `pinch:made-yours:declined:${userId}`;
const declinedNotesKey = (userId: string) => `pinch:made-yours:declined-notes:${userId}`;
const petOffersKey = (userId: string) => `pinch:made-yours:pet-offers:${userId}`;
const MAX_DECLINED = 40;

/** Whether the invite to set up the kitchen was closed. True when it can't tell, so it never nags. */
export async function inviteClosed(userId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(inviteKey(userId))) === '1';
  } catch {
    return true;
  }
}

export async function closeInvite(userId: string): Promise<void> {
  await AsyncStorage.setItem(inviteKey(userId), '1').catch(() => undefined);
}

/** The "Always use less garlic?" questions answered with No (tweakKey). */
export async function declinedTweaks(userId: string): Promise<string[]> {
  return readList(declinedKey(userId));
}

async function readList(storageKey: string): Promise<string[]> {
  try {
    const parsed: unknown = JSON.parse((await AsyncStorage.getItem(storageKey)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === 'string') : [];
  } catch {
    return [];
  }
}

export async function declineTweak(userId: string, key: string): Promise<void> {
  const declined = (await declinedTweaks(userId)).filter((other) => other !== key);
  await AsyncStorage.setItem(declinedKey(userId), JSON.stringify([...declined, key].slice(-MAX_DECLINED))).catch(() => undefined);
}

/** The notes answered with No when Pinch offered to put them into their recipe (noteAnswerKey). `userId`: 'guest' for a guest. */
export async function declinedNotes(userId: string): Promise<string[]> {
  return readList(declinedNotesKey(userId));
}

export async function declineNote(userId: string, key: string): Promise<void> {
  const next = withNoteAnswer(await declinedNotes(userId), key);
  await AsyncStorage.setItem(declinedNotesKey(userId), JSON.stringify(next)).catch(() => undefined);
}

/**
 * Whether "Want a warning when a recipe has food that is bad for dogs?" was answered, yes or no (PIN-241). `userId`:
 * 'guest' for a guest. True when it can't tell, so it never nags.
 */
export async function petOfferAnswered(userId: string, pet: PetKey): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(petOffersKey(userId));
    return raw !== null && (await readList(petOffersKey(userId))).includes(pet);
  } catch {
    return true;
  }
}

export async function answerPetOffer(userId: string, pet: PetKey): Promise<void> {
  const answered = (await readList(petOffersKey(userId))).filter((other) => other !== pet);
  await AsyncStorage.setItem(petOffersKey(userId), JSON.stringify([...answered, pet])).catch(() => undefined);
}
