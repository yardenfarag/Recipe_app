import { logTap } from '@/lib/interactionLog';

/**
 * How long a cold start takes until the Library shows recipes (PIN-198), for the admin Activity log:
 * 'library.first_shown' with the milliseconds and whether they came from the phone's saved copy.
 */

type RnPerformance = {
  now?: () => number;
  rnStartupTiming?: { startTime?: number | null; executeJavaScriptBundleEntryPointStart?: number | null };
};

const clock = (globalThis as { performance?: RnPerformance }).performance;
const now = () => clock?.now?.() ?? Date.now();
const loadedAt = now();

/** Longer than this, the app was opened by something else (a push in the background) and shown later. */
const TOO_LONG_MS = 60_000;
let logged = false;

/** The first call after the app starts logs; the rest do nothing. */
export function logLibraryFirstShown(source: 'saved' | 'network'): void {
  if (logged) return;
  logged = true;
  const timing = clock?.rnStartupTiming;
  // When the phone started the app, else when its code started running.
  const start = timing?.startTime ?? timing?.executeJavaScriptBundleEntryPointStart ?? loadedAt;
  const ms = Math.round(now() - start);
  if (ms > 0 && ms < TOO_LONG_MS) logTap('library.first_shown', { ms, source });
}
