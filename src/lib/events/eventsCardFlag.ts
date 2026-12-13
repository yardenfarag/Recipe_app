import AsyncStorage from '@react-native-async-storage/async-storage';

/** Whether the "Cooking for guests?" invitation in the Library was hidden (PIN-223). Remembered on this phone. */
const HIDDEN_KEY = 'pinch:events-card-hidden';

export async function eventsCardHidden(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(HIDDEN_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function hideEventsCard(): Promise<void> {
  // Best effort: at worst the card is there again next time.
  await AsyncStorage.setItem(HIDDEN_KEY, '1').catch(() => undefined);
}
