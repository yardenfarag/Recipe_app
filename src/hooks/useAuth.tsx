import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { forgetChats, sweepOldChats } from '@/lib/chat/chatControllers';
import { logAuth } from '@/lib/interactionLog';
import { migrateGuestDataToSupabase } from '@/lib/migrateGuestData';
import { clearPurchasesUser, configurePurchases } from '@/lib/purchases';
import { subscribeOffline, isOffline } from '@/lib/network';
import { forgetSavedRecipes, retryFailedReads } from '@/lib/recipeCache';
import { forgetKitchenCopy } from '@/lib/savedKitchen';
import { forgetPantryCopy } from '@/lib/savedPantry';
import { readSavedSession, renewSessionNow } from '@/lib/savedSession';
import { setSignedIn } from '@/lib/signedInFlag';
import { createAuthActivityTracker } from '@shared/lib/authActivity';
import { isNetworkError } from '@shared/lib/networkError';
import { forgetPerUser } from '@shared/lib/perUser';
import { runSingleFlight } from '@shared/lib/singleFlight';
import { supabase } from '@/lib/supabase/client';

export type MigrationStatus = 'idle' | 'running' | 'done' | 'error';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  migrationStatus: MigrationStatus;
  migrationError: string | null;
  retryMigration: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  user: null,
  loading: true,
  migrationStatus: 'idle',
  migrationError: null,
  retryMigration: async () => {},
});

// Logins and signups for the activity log; the rules are shared with the web app (ADR 020).
const authActivity = createAuthActivityTracker();

function logAuthChange(event: string, nextSession: Session | null) {
  const activity = authActivity(event, nextSession);
  if (activity) logAuth(activity.name, activity.properties);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<Session | null>(null);
  const setSession = useCallback((next: Session | null) => {
    setSignedIn(next != null);
    setSessionState(next);
  }, []);
  const [loading, setLoading] = useState(true);
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const [migrationStatus, setMigrationStatus] = useState<MigrationStatus>('idle');
  const migrationFlights = useRef(new Map<string, Promise<void>>());

  const runMigration = useCallback(async (userId: string) => {
    return runSingleFlight(migrationFlights.current, userId, async () => {
      setMigrationStatus('running');
      try {
        await migrateGuestDataToSupabase(userId);
        setMigrationError(null);
        setMigrationStatus('done');
      } catch (err) {
        console.error('[guest-migration] sync failed', err);
        setMigrationError('migration_failed');
        setMigrationStatus('error');
      }
    });
  }, []);

  const retryMigration = useCallback(async () => {
    const userId = session?.user?.id;
    if (!userId) return;
    await runMigration(userId);
  }, [runMigration, session?.user?.id]);

  useEffect(() => {
    // The session as it was saved on this phone, shown at once (PIN-198). `getSession` first renews an old one, which
    // takes up to half a minute without a connection, and then answers "nobody". The server still has the last word:
    // a session it turns down ends in SIGNED_OUT.
    const saved = readSavedSession().catch(() => null);
    let answered = false;
    void saved.then((stored) => {
      if (!stored || answered) return;
      setSession(stored);
      setLoading(false);
    });

    supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!data.session && isNetworkError(error) && (await saved)) {
          // Signed in, without a connection: old Pinchat conversations still go (see below).
          sweepOldChats();
          return;
        }
        answered = true;
        setSession(data.session);
        setLoading(false);
        if (!data.session) {
          setMigrationStatus('idle');
          // Nobody is signed in here any more: nor should their recipes be.
          void forgetSavedRecipes().catch(() => undefined);
          void forgetKitchenCopy().catch(() => undefined);
          // Nor their Pinchat conversations (PIN-245): the session may have ended while the app was closed.
          forgetChats();
          return;
        }
        // Signed in: Pinchat conversations older than 24 hours go, whether or not Pinchat is opened again.
        sweepOldChats();
        // Cold start with an existing session never fires SIGNED_IN — still
        // retry guest→cloud sync (no-op when local stores are empty).
        const userId = data.session.user.id;
        setTimeout(() => {
          void runMigration(userId);
        }, 0);
      })
      .catch(() => {
        answered = true;
        setSession(null);
        setLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // "Nobody" at start-up can also mean the session couldn't be renewed. getSession, above, tells the two apart.
      if (event === 'INITIAL_SESSION' && !nextSession) {
        void saved.then((stored) => logAuthChange(event, stored));
        return;
      }
      answered = true;
      setSession(nextSession);
      setLoading(false);
      logAuthChange(event, nextSession);

      // Migrate guest recipes on fresh sign-in. Deferred out of the callback
      // to avoid the supabase-js "do not call other methods inside the
      // onAuthStateChange callback" deadlock. Idempotent — the local store is
      // cleared after a successful migration, so repeat events are no-ops.
      if (event === 'SIGNED_IN' && nextSession?.user) {
        const userId = nextSession.user.id;
        setTimeout(() => {
          void runMigration(userId);
        }, 0);
      }

      if (event === 'SIGNED_OUT') {
        setMigrationStatus('idle');
        setMigrationError(null);
        // The copy of the pantry the Library's filter reads (PIN-195) doesn't outlast the session on this phone.
        void forgetPantryCopy().catch(() => undefined);
        // Nor the copy of their allergies and other answers (PIN-266).
        void forgetKitchenCopy().catch(() => undefined);
        // Nor does the saved copy of their Library (PIN-198).
        void forgetSavedRecipes().catch(() => undefined);
        // Nor what the screens keep of their list, pantry, collections and plan (PIN-199).
        forgetPerUser();
        // Nor the Pinchat conversations kept on this phone (PIN-245).
        forgetChats();
      }

      // What was asked for while the session couldn't be renewed.
      if (event === 'TOKEN_REFRESHED') setTimeout(retryFailedReads, 0);
    });

    // Back online: renew an expired session now, not at supabase-js's next try up to a minute later.
    const stopWatching = subscribeOffline(() => {
      if (!isOffline()) void renewSessionNow();
    });

    return () => {
      sub.subscription.unsubscribe();
      stopWatching();
    };
  }, [runMigration, setSession]);

  useEffect(() => {
    if (loading) return;
    if (session?.user.id) {
      void configurePurchases(session.user.id).catch((error) => {
        console.warn('[purchases] configure failed', error);
      });
    } else {
      void clearPurchasesUser().catch((error) => {
        console.warn('[purchases] logout failed', error);
      });
    }
  }, [loading, session?.user.id]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      migrationStatus,
      migrationError,
      retryMigration,
    }),
    [session, loading, migrationStatus, migrationError, retryMigration],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
