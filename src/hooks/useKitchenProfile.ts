import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuth } from '@/hooks/useAuth';
import {
  EMPTY_KITCHEN_PROFILE,
  KITCHEN_WAIT_MS,
  addPantryStaple,
  loadGuestKitchenProfile,
  removePantryStaple,
  saveGuestKitchenProfile,
  type KitchenProfile,
} from '@/lib/kitchenProfile';
import { isPantryStaple } from '@shared/lib/pantryStaples';
import { fetchCloudKitchenProfile, saveCloudKitchenProfile } from '@/lib/supabase/kitchen';
import { logKitchenChanges } from '@/lib/interactionLog';
import { readKitchenCopy, saveKitchenCopy } from '@/lib/savedKitchen';

/**
 * The last profile read or saved in this session, and whose it is. A recipe opens on it, so its servings don't jump
 * from the recipe's count to the cook's a moment later. Another person's is never shown: the key is the account.
 */
let lastKnown: { key: string; profile: KitchenProfile } | null = null;
const keyOf = (userId: string | undefined) => userId ?? 'guest';
const knownFor = (userId: string | undefined) => (lastKnown?.key === keyOf(userId) ? lastKnown.profile : null);

/** The signed-in cook's profile, when this session has read or saved it. */
export const knownKitchen = (userId: string) => knownFor(userId);

/**
 * Kitchen prefs (diets, swaps, pantry) for the current guest or signed-in user.
 */
export function useKitchenProfile() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [profile, setProfile] = useState<KitchenProfile>(() => knownFor(user?.id) ?? EMPTY_KITCHEN_PROFILE);
  /** The profile is really theirs, not the empty one shown until it is read. */
  const [known, setKnown] = useState(() => knownFor(user?.id) !== null);
  /** Whose copy on the phone is shown, until the account is read. */
  const [copyOf, setCopyOf] = useState<string | null>(null);
  /** Whose profile couldn't be read (or not soon), with nothing of theirs on the phone either. */
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef<KitchenProfile | null>(null);
  const savingRef = useRef(false);
  const profileRef = useRef(profile);
  /** The profile as last saved, to log what each save changed (admin flow). */
  const savedRef = useRef<KitchenProfile | null>(null);

  /** Resolves to whether it could be read. */
  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    const key = keyOf(user?.id);
    let answered = false;
    // What the phone kept shows at once. It can be old, so it only shows: `known` stays false and nothing is saved over
    // the account from it.
    const copying = user && !knownFor(user.id) ? readKitchenCopy(user.id) : Promise.resolve(null);
    const showCopy = async () => {
      const copy = await copying;
      if (!copy || answered) return;
      profileRef.current = copy;
      setProfile(copy);
      setCopyOf(key);
    };
    void showCopy();
    const slow = setTimeout(async () => {
      if (!knownFor(user?.id) && !(await copying) && !answered) setFailedFor(key);
    }, KITCHEN_WAIT_MS);
    try {
      const next = user
        ? await fetchCloudKitchenProfile(user.id)
        : await loadGuestKitchenProfile();
      answered = true;
      profileRef.current = next;
      savedRef.current = next;
      lastKnown = { key: keyOf(user?.id), profile: next };
      setProfile(next);
      setKnown(true);
      setFailedFor(null);
      if (user) void saveKitchenCopy(user.id, next).catch(() => undefined);
      return true;
    } catch {
      // Offline, say: what this session last saw, or else the copy on the phone, is better than nothing.
      const copy = await copying;
      answered = true;
      const kept = knownFor(user?.id);
      const shown = kept ?? copy;
      profileRef.current = shown ?? EMPTY_KITCHEN_PROFILE;
      setProfile(profileRef.current);
      setKnown(kept !== null);
      setCopyOf(copy ? key : null);
      setFailedFor(shown ? null : key);
      return false;
    } finally {
      clearTimeout(slow);
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const persist = useCallback(
    /** Shows it at once. False when saving it failed. */
    async (next: KitchenProfile): Promise<boolean> => {
      profileRef.current = next;
      setProfile(next);
      pendingRef.current = next;
      if (savingRef.current) return true;
      savingRef.current = true;
      let saved = true;
      setSaving(true);
      setError(null);
      try {
        while (pendingRef.current) {
          const toSave = pendingRef.current;
          pendingRef.current = null;
          if (user) await saveCloudKitchenProfile(user.id, toSave);
          else await saveGuestKitchenProfile(toSave);
          logKitchenChanges(savedRef.current, toSave);
          savedRef.current = toSave;
          lastKnown = { key: keyOf(user?.id), profile: toSave };
          if (user) void saveKitchenCopy(user.id, toSave).catch(() => undefined);
        }
      } catch {
        saved = false;
        setError(t('settings.kitchenSaveFailed'));
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
      if (pendingRef.current) void persist(pendingRef.current);
      return saved;
    },
    [t, user],
  );

  const keepStaple = useCallback(
    (name: string) => {
      void persist(addPantryStaple(profileRef.current, name));
    },
    [persist],
  );

  const dropStaple = useCallback(
    (name: string) => {
      void persist(removePantryStaple(profileRef.current, name));
    },
    [persist],
  );

  const stapleSaved = useCallback(
    (name: string) => isPantryStaple(name, profile.pantryStaples),
    [profile.pantryStaples],
  );

  return {
    profile,
    known,
    /** What is shown is theirs, if maybe old: recipes can be checked against it. */
    ready: known || copyOf === keyOf(user?.id),
    /** It couldn't be read and the phone has no copy: a recipe can't be checked for their allergies (PIN-266). */
    failed: failedFor === keyOf(user?.id),
    loading,
    saving,
    error,
    persist,
    keepStaple,
    dropStaple,
    stapleSaved,
    pantryStaples: profile.pantryStaples,
    /** Re-reads the saved profile, e.g. when a screen that stays mounted regains focus. */
    reload: load,
  };
}
