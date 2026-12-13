import { fetchHubPeek, type HubPeek } from './supabase/cookingHub';
import { fetchRecipeCount } from './supabase/recipes';

/**
 * The numbers on the My Library / Hub switch (PIN-226), kept while the app is open so going between the two doesn't
 * ask again. The Library tells its own number, which it knows from its list; the Hub asks when nobody has told it.
 */
export type HomeCounts = { userId: string | null; recipes: number | null; hub: HubPeek | null };

const EMPTY: HomeCounts = { userId: null, recipes: null, hub: null };
let counts = EMPTY;
let askingHub = false;
const listeners = new Set<() => void>();

function set(next: Partial<HomeCounts>) {
  counts = { ...counts, ...next };
  for (const listener of listeners) listener();
}

/** Another account starts without a number of its own. The Hub is the same for everyone. */
function forUser(userId: string) {
  if (counts.userId !== userId) set({ userId, recipes: null });
}

export const homeCounts = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get: () => counts,
  empty: () => EMPTY,

  /** The page showing the Library knows how many there are. */
  tellRecipes(userId: string, recipes: number) {
    forUser(userId);
    if (counts.recipes !== recipes) set({ recipes });
  },

  /** Asks for what isn't known yet. Without an answer the buttons just have no number. */
  async ask(userId: string): Promise<void> {
    forUser(userId);
    const asks: Promise<unknown>[] = [];
    if (counts.recipes == null) {
      asks.push(
        fetchRecipeCount().then((recipes) => {
          if (counts.userId === userId && counts.recipes == null) set({ recipes });
        }),
      );
    }
    if (!counts.hub && !askingHub) {
      askingHub = true;
      asks.push(
        fetchHubPeek()
          .then((hub) => set({ hub }))
          .finally(() => {
            askingHub = false;
          }),
      );
    }
    await Promise.allSettled(asks);
  },

  /** Saved from the Hub, or taken back when that failed: the number follows at once. */
  bump(by: number) {
    if (counts.recipes != null) set({ recipes: Math.max(0, counts.recipes + by) });
  },
};

/** For tests. */
export function resetHomeCounts() {
  counts = EMPTY;
  askingHub = false;
}
