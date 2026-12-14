import type { KitchenProfile } from "@shared/lib/kitchenProfile";
import { perUser } from "@shared/lib/perUser";
import { fetchCloudKitchenProfile, saveCloudKitchenProfile } from "@shared/lib/supabase/kitchen";

import { logKitchenChanges } from "@/lib/activity/activityLog";

/**
 * The signed-in person's kitchen profile, kept in memory while the app is open, so a recipe opens at their servings
 * without a jump. Settings, the first-run questions and the recipe page all put what they read or saved here. Another
 * account, or signing out, starts fresh (`perUser`).
 */
function createMemory() {
  let profile: KitchenProfile | null = null;
  /** Counts what was put here, so a read that started before a save can't bring the old answers back. */
  let version = 0;
  let reading: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const remember = (next: KitchenProfile) => {
    profile = next;
    version += 1;
    for (const listener of listeners) listener();
  };
  return {
    read: () => profile,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    remember,
    /** Reads the account again, once for everyone who asks meanwhile. Rejects when it can't; what is here stays. */
    refresh: (userId: string): Promise<void> => {
      const asked = version;
      reading ??= fetchCloudKitchenProfile(userId)
        .then((next) => {
          if (version === asked) remember(next);
        })
        .finally(() => {
          reading = null;
        });
      return reading;
    },
  };
}

export const kitchenMemory = perUser(() => createMemory());

/** Call with every profile read from, or saved to, the account. */
export function rememberKitchen(userId: string, profile: KitchenProfile): void {
  kitchenMemory(userId).remember(profile);
}

/**
 * One change to the profile from outside Settings ("Do this every time", a habit from a note). It starts from the
 * account's own copy, never from memory, so it can't undo an answer given on another device. Throws when it can't save.
 */
export async function changeKitchen(userId: string, change: (profile: KitchenProfile) => KitchenProfile): Promise<void> {
  const before = await fetchCloudKitchenProfile(userId);
  const next = change(before);
  await saveCloudKitchenProfile(userId, next);
  rememberKitchen(userId, next);
  logKitchenChanges(before, next);
}
