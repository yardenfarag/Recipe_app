"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { hubSavesFor, type CardSave, type HubSaves } from "@shared/lib/hubSaves";
import type { RecipeCard } from "@shared/types/recipeCard";

import { useAuth } from "@/components/AuthProvider";
import "@/lib/hub/hubFitApp";

const NONE: HubSaves = {};

/** Which Hub cards are already in the cook's Library, and saving one from its card (shared/lib/hubSaves.ts). */
export function useSavedHubCards(cards: RecipeCard[], onFailed: () => void) {
  const saves = hubSavesFor(useAuth().user?.id ?? "");
  const saved = useSyncExternalStore(saves.subscribe, saves.get, () => NONE);

  // Opening the Hub again looks every card up again: one may have been deleted from the Library since.
  useEffect(() => {
    void saves.check(Object.keys(saves.get()), true);
  }, [saves]);
  useEffect(() => {
    void saves.check(cards.map((card) => card.id));
  }, [cards, saves]);

  return useCallback(
    (cardId: string): CardSave =>
      cardId in saved ? { saved: true, recipeId: saved[cardId] } : { saved: false, onSave: () => void saves.save(cardId).catch(onFailed) },
    [onFailed, saved, saves],
  );
}
