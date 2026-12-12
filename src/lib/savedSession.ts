import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase/client';

/**
 * The session supabase-js keeps on the phone, read without it (PIN-198). Its own `getSession` renews an expired
 * session before answering, so without a connection it says nobody is signed in, though the session is still good.
 */
export async function readSavedSession(): Promise<Session | null> {
  // The key supabase-js made from the project URL.
  const key = Reflect.get(supabase.auth, 'storageKey') as unknown;
  if (typeof key !== 'string' || !key) return null;
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Session> | null;
    return value?.access_token && value.refresh_token && value.user?.id ? (value as Session) : null;
  } catch {
    return null;
  }
}

/**
 * Renews an expired session once the connection is back. supabase-js refuses to try again for a minute after a try
 * that got no answer; that memory is dropped first. If a later version names it differently, it just waits the minute.
 */
export async function renewSessionNow(): Promise<void> {
  Reflect.set(supabase.auth, 'lastRefreshFailure', null);
  await supabase.auth.getSession().catch(() => undefined);
}
