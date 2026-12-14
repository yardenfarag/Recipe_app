import AsyncStorage from '@react-native-async-storage/async-storage';

/** Answers to small questions about "Made yours", kept on this phone per account, so none is asked twice. */
const inviteKey = (userId: string) => `pinch:made-yours:invite-closed:${userId}`;
const declinedKey = (userId: string) => `pinch:made-yours:declined:${userId}`;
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
  try {
    const parsed: unknown = JSON.parse((await AsyncStorage.getItem(declinedKey(userId))) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === 'string') : [];
  } catch {
    return [];
  }
}

export async function declineTweak(userId: string, key: string): Promise<void> {
  const declined = (await declinedTweaks(userId)).filter((other) => other !== key);
  await AsyncStorage.setItem(declinedKey(userId), JSON.stringify([...declined, key].slice(-MAX_DECLINED))).catch(() => undefined);
}
