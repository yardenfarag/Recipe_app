import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { refreshSavedLibrary } from '@/lib/recipeCache';
import { hubSavesFor, type CardSave } from '@shared/lib/hubSaves';
import type { RecipeCard } from '@shared/types/recipeCard';

/**
 * Which Hub cards are already in the cook's Library, and saving one from its card (shared/lib/hubSaves.ts). A saved
 * one is read into the phone's copy of the Library at once, so it is there offline too.
 */
export function useSavedHubCards(cards: RecipeCard[], onFailed: (error: unknown) => void) {
  const { user } = useAuth();
  const userId = user?.id;
  const saves = hubSavesFor(userId ?? '');
  const saved = useSyncExternalStore(saves.subscribe, saves.get);

  // Coming back to the Hub looks every card up again: one may have been saved or deleted on another screen.
  useFocusEffect(
    useCallback(() => {
      if (userId) void saves.check(Object.keys(saves.get()), true);
    }, [saves, userId]),
  );
  useEffect(() => {
    if (userId) void saves.check(cards.map((card) => card.id));
  }, [cards, saves, userId]);

  return useCallback(
    (cardId: string): CardSave =>
      cardId in saved
        ? { saved: true, recipeId: saved[cardId] }
        : {
            saved: false,
            onSave: () => {
              saves
                .save(cardId)
                .then(() => (userId ? refreshSavedLibrary(userId) : undefined))
                .catch(onFailed);
            },
          },
    [onFailed, saved, saves, userId],
  );
}
