import * as ImagePicker from 'expo-image-picker';
import { t } from 'i18next';
import { Linking, Platform } from 'react-native';

import { askConfirm, showNotice } from '@/lib/dialog';
import { logTap } from '@/lib/interactionLog';

export type PhotoSource = 'camera' | 'library';

/**
 * What the photo is for. It prefixes the outcome events in the Activity log, e.g. `pantry_scan.permission_denied`,
 * so they sit next to the screen's own taps.
 */
export type PhotoPurpose = 'pantry_scan' | 'snap.photo' | 'recipe_editor.photo' | 'settings.avatar';

/**
 * Asks for the camera or the photo library. When the answer is no, it logs `<purpose>.permission_denied` and says how to turn
 * access on. iOS shows its own prompt only once, so on a phone the alert has an Open Settings button that goes straight to
 * Pinch's page in the phone's Settings.
 */
export async function ensurePhotoPermission(source: PhotoSource, purpose: PhotoPurpose): Promise<boolean> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (permission.granted) return true;

  logTap(`${purpose}.permission_denied`, { source, can_ask_again: permission.canAskAgain });
  const title = t('settings.permissionNeededTitle');
  const message = source === 'camera' ? t('settings.permissionCamera') : t('settings.permissionLibrary');

  if (Platform.OS === 'web') {
    await showNotice({ title, message });
    return false;
  }

  const open = await askConfirm({
    title,
    message,
    confirmLabel: t('settings.openSettings'),
    cancelLabel: t('common.notNow'),
  });
  logTap(`${purpose}.permission_alert.${open ? 'open_settings' : 'not_now'}`, { source });
  if (open) void Linking.openSettings().catch(() => {});
  return false;
}

/** The person closed the camera or the library without picking anything. */
export function logPickerCancelled(source: PhotoSource, purpose: PhotoPurpose): void {
  logTap(`${purpose}.picker_cancelled`, { source });
}

/** A picked photo couldn't be read or made small enough to send. */
export function logPhotoUnreadable(source: PhotoSource, purpose: PhotoPurpose): void {
  logTap(`${purpose}.photo_unreadable`, { source });
}
