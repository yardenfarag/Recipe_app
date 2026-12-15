import { homeCounts } from './homeCounts';
import { saveFromHub } from './hubFit';
import { perUser } from './perUser';
import { fetchSavedHubCards } from './supabase/cookingHub';

/** A Hub card's save button: free to take, or already in the Library as `recipeId` (null while it is being saved). */
export type CardSave = { saved: false; onSave: () => void } | { saved: true; recipeId: string | null };

/** Card id → recipe id, or null while its save is on the way. A card that isn't here can be saved. */
export type HubSaves = Readonly<Record<string, string | null>>;

/**
 * Which Hub cards are already in the cook's Library, and saving one from its card (PIN-226). A save shows at once and
 * is put back if it fails (ADR 037). Until the check has answered, a card offers to be saved: saving one that is
 * already there gives back the recipe they have. With "Make every recipe mine" on, it is then fitted to them (hubFit.ts).
 */
export function createHubSaves(userId: string) {
  let saves: HubSaves = {};
  const asked = new Set<string>();
  const listeners = new Set<() => void>();
  const set = (next: HubSaves) => {
    saves = next;
    for (const listener of listeners) listener();
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: () => saves,

    /** Looks up the cards not looked up before; with `again`, all of them (the Library may have changed since). */
    async check(cardIds: string[], again = false): Promise<void> {
      const ids = again ? cardIds : cardIds.filter((id) => !asked.has(id));
      if (ids.length === 0) return;
      for (const id of ids) asked.add(id);
      const before = saves;
      try {
        const found = await fetchSavedHubCards(ids);
        const next: Record<string, string | null> = { ...saves };
        for (const id of ids) {
          // Being saved, or saved since this asked: that is newer than the answer.
          if (saves[id] === null || saves[id] !== before[id]) continue;
          if (found[id]) next[id] = found[id];
          else if (again) delete next[id];
        }
        set(next);
      } catch {
        // Asked again with the next page.
        for (const id of ids) asked.delete(id);
      }
    },

    /** Saves a card and gives the recipe's id. Rejects, with the card put back, when that failed. */
    async save(cardId: string): Promise<string> {
      set({ ...saves, [cardId]: null });
      homeCounts.bump(1);
      try {
        const recipeId = await saveFromHub(userId, cardId);
        set({ ...saves, [cardId]: recipeId });
        return recipeId;
      } catch (err) {
        const next = { ...saves };
        delete next[cardId];
        set(next);
        homeCounts.bump(-1);
        throw err;
      }
    },
  };
}

export const hubSavesFor = perUser((userId) => createHubSaves(userId));
