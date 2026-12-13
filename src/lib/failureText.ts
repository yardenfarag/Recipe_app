import type { TFunction } from 'i18next';
import { Alert } from 'react-native';

import { isOffline } from '@/lib/network';
import { isNetworkError } from '@shared/lib/networkError';
import { showToast } from '@shared/lib/toast';
import { joinErrorSentences } from '@shared/lib/translateAppError';

/** True when a change failed because the phone couldn't reach Pinch. */
function noConnection(err: unknown): boolean {
  return isOffline() || isNetworkError(err);
}

/**
 * What to say when a change couldn't be saved: "Couldn't save. You're offline." without a connection, otherwise
 * `message`. Changes are never queued for later (PIN-198), so this has to be plain.
 */
export function saveFailedText(err: unknown, t: TFunction, message: string): string {
  return noConnection(err) ? t('states.cantSaveOffline') : message;
}

/** The same as a system alert: the one sentence offline, otherwise `title` and `body`. */
export function alertSaveFailed(err: unknown, t: TFunction, title: string, body?: string): void {
  if (noConnection(err)) Alert.alert(t('states.cantSaveOffline'));
  else Alert.alert(title, body);
}

/**
 * The same as a toast, for a change that was on screen already and has just been put back (PIN-199). Not from an open
 * sheet: a toast sits under it.
 */
export function toastSaveFailed(err: unknown, t: TFunction, title: string, body?: string): void {
  showToast(saveFailedText(err, t, body ? joinErrorSentences(title, body) : title), 'error');
}
