import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { isNetworkError } from '@shared/lib/networkError';

/**
 * Whether the phone can reach Pinch (PIN-198). Judged by our own requests rather than by the phone's signal bars, so
 * wifi that is connected but has no internet counts as offline too: when a request gets no answer, one small check
 * request decides. While offline the check repeats, and the first answer from the server brings everything back.
 */

const CHECK_TIMEOUT_MS = 5000;
const CHECK_EVERY_MS = 10_000;

let offline = false;
let check: (() => Promise<unknown>) | null = null;
let checking: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

export function isOffline(): boolean {
  return offline;
}

export function subscribeOffline(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True while the phone can't reach Pinch. */
export function useOffline(): boolean {
  return useSyncExternalStore(subscribeOffline, isOffline, isOffline);
}

function setOffline(next: boolean): void {
  if (timer) clearTimeout(timer);
  timer = next ? setTimeout(() => void checkConnection(), CHECK_EVERY_MS) : null;
  if (offline === next) return;
  offline = next;
  // TanStack Query reads what is on screen again when this turns true.
  onlineManager.setOnline(!next);
  for (const listener of listeners) listener();
}

/** Asks the server for a sign of life, once at a time, and sets `isOffline` from the result. */
export function checkConnection(): Promise<void> {
  if (!check) return Promise.resolve();
  // In the background a check would fail for other reasons and keep the radio on; the foreground checks again.
  if (AppState.currentState === 'background') return Promise.resolve();
  checking ??= check()
    .then(
      () => setOffline(false),
      () => setOffline(true),
    )
    .finally(() => {
      checking = null;
    });
  return checking;
}

type TrackedFetchOptions = {
  /** The project URL and publishable key, for the check request and to recognise a signed-out request. */
  url: string;
  key: string;
  /** True while someone is signed in on this phone. */
  signedIn: () => boolean;
  fetch?: typeof fetch;
};

/**
 * The fetch the Supabase client uses. It keeps `isOffline` up to date, and stops one kind of request: a database call
 * sent without the session while someone is signed in. supabase-js does that when the session has expired and can't
 * be renewed (no connection), and the database answers a stranger with empty lists. An empty answer would look like
 * an empty Library and replace the saved copy, so it fails as the connection problem it is.
 */
export function createTrackedFetch({ url, key, signedIn, fetch: send }: TrackedFetchOptions): typeof fetch {
  const run: typeof fetch = (input, init) => (send ?? fetch)(input, init);

  check = async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
    try {
      await run(`${url}/auth/v1/health`, { headers: { apikey: key }, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
  };
  AppState.addEventListener('change', (state) => {
    if (state === 'active' && offline) void checkConnection();
  });

  return async (input, init) => {
    const address = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (
      address.startsWith(`${url}/rest/v1/`) &&
      signedIn() &&
      new Headers(init?.headers).get('Authorization') === `Bearer ${key}`
    ) {
      throw new TypeError('Network request failed');
    }
    try {
      const response = await run(input, init);
      if (offline) setOffline(false);
      return response;
    } catch (err) {
      if (isNetworkError(err)) void checkConnection();
      throw err;
    }
  };
}

/** Tests only. */
export function resetNetworkForTests(): void {
  setOffline(false);
  check = null;
  checking = null;
}
