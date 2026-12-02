import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';

import { getInstallId } from '@/lib/installId';
import { createInteractionQueue, newSessionId, type InteractionEvent } from '@shared/lib/interactionQueue';
import type { KitchenProfile } from '@shared/lib/kitchenProfile';
import { kitchenSettingChanges, type SettingName, type SettingValue } from '@shared/lib/settingChanges';

/**
 * Screen views and taps for the admin Activity page (admin/activity).
 *
 * Call `logTap('area.action')` from any handler, or use the Pressable from
 * '@/components/ui/Pressable', which does it for you via `trackId`. Names must
 * be fixed ids: never put a recipe title, email, or anything typed into a name
 * or property.
 */

export const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
export const appVersion = (() => {
  const version = Constants.nativeAppVersion ?? Constants.expoConfig?.version ?? '';
  return (__DEV__ ? `${version}-dev` : version).slice(0, 24) || null;
})();

let installId: string | null = null;
let updateId: string | null | undefined;

/**
 * The over-the-air update this phone is running (ADR 030). Null when it runs the code that came
 * with the store version, and on web and in development, where there are no updates. Loaded on
 * first send like the Supabase client; if it can't be read, events are logged without it.
 */
async function runningUpdateId(): Promise<string | null> {
  if (updateId === undefined) {
    try {
      const Updates = await import('expo-updates');
      updateId = Updates.isEnabled && !Updates.isEmbeddedLaunch ? Updates.updateId : null;
    } catch {
      updateId = null;
    }
  }
  return updateId;
}

async function sendBatch(sessionId: string, events: InteractionEvent[]): Promise<void> {
  installId ??= await getInstallId();
  const update = await runningUpdateId();
  // Loaded on first send so every button doesn't import the Supabase client.
  const { supabase } = await import('@/lib/supabase/client');
  const { error } = await supabase.rpc('log_interaction_events', {
    p_session_id: sessionId,
    p_guest_install_id: installId,
    p_platform: platform,
    p_app_version: appVersion,
    p_events: events.map(({ kind, name, screen, at, properties }) => ({
      kind,
      name,
      screen,
      at,
      properties: update ? { ...properties, update_id: update } : (properties ?? {}),
    })),
  });
  if (error) {
    // A rejected payload won't succeed on retry; only network errors are worth one.
    if (error.code === '22023' || error.code === '23514') return;
    throw error;
  }
}

const queue = createInteractionQueue({ send: sendBatch, newSessionId });

let lifecycleStarted = false;
function startLifecycle() {
  if (lifecycleStarted) return;
  lifecycleStarted = true;
  AppState.addEventListener('change', (state) => {
    if (state === 'active') queue.onForeground();
    else queue.onBackground();
  });
}

export function logScreen(route: string): void {
  startLifecycle();
  queue.screen(route);
}

/** 'auth.login', 'auth.signup', 'auth.logout', 'auth.signin_failed', ... */
export function logAuth(name: string, properties?: InteractionEvent['properties']): void {
  startLifecycle();
  queue.auth(name, properties);
}

/** Sends whatever is queued now, e.g. before signing out changes who the rows belong to. */
export function flushInteractions(): Promise<void> {
  return queue.flush();
}

export function logTap(id: string, properties?: InteractionEvent['properties']): void {
  startLifecycle();
  queue.tap(id, properties);
}

/** A choice they saved, with its new value: ('theme', 'dark'), ('haptics', false). Names in shared/lib/settingChanges.ts. */
export function logSetting(name: SettingName, value?: SettingValue): void {
  startLifecycle();
  queue.setting(name, value);
}

/** Each change between two kitchen profiles (diet, servings, avoid list…), as settings. */
export function logKitchenChanges(before: KitchenProfile | null | undefined, after: KitchenProfile): void {
  for (const change of kitchenSettingChanges(before, after)) logSetting(change.name, change.value);
}
