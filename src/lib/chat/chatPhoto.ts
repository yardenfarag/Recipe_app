import { File, Paths } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import {
  ensurePhotoPermission,
  logPhotoUnreadable,
  logPickerCancelled,
  type PhotoSource,
} from '@/lib/photoPermission';

/** A photo ready for a Pinchat question: the JPEG to send, and a small copy to show in the conversation. */
export type ChatPhoto = {
  /** Base64, no `data:` prefix. */
  base64: string;
  /** A `data:image/jpeg;base64,…` picture about 200 px on its long side. */
  thumbnail: string;
};

const THUMBNAIL_SIDE = 200;
/** The server takes up to 1.4M characters. */
const MAX_CHARS = 1_300_000;
const ATTEMPTS: readonly { side: number; compress: number }[] = [
  { side: 1280, compress: 0.7 },
  { side: 1024, compress: 0.5 },
];

/** A path as iOS and Android both write it: no `file://`, and no `/private` in front of `/var`. */
function plainPath(uri: string): string {
  let path = uri.replace(/^file:\/\//, '');
  try {
    path = decodeURI(path);
  } catch {
    // Not encoded.
  }
  return path.replace(/^\/private\/var\//, '/var/');
}

/**
 * True for a file in the app's own cache folder, where the picker and the resizing put their copies. Nothing
 * anywhere else is ever deleted: never a picture in the person's own library.
 */
function inAppCache(uri: string): boolean {
  if (!uri.startsWith('file:') || uri.includes('/../')) return false;
  try {
    const cache = plainPath(Paths.cache.uri).replace(/\/+$/, '');
    return cache.length > 1 && plainPath(uri).startsWith(`${cache}/`);
  } catch {
    return false;
  }
}

/** The photo is sent, never stored: the copies the camera, the library and the resizing left behind are removed. */
function forget(uris: readonly (string | null | undefined)[]): void {
  for (const uri of new Set(uris)) {
    if (!uri || !inAppCache(uri)) continue;
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch {
      // The system clears its cache folder on its own.
    }
  }
}

/** Draws the picture again with its long side at most `side`. Drawing it leaves the rest of the file behind. */
function redraw(uri: string, width: number, height: number, side: number, compress: number) {
  const longest = Math.max(width, height);
  const target = longest > 0 ? Math.min(side, longest) : side;
  const resize = width >= height ? { width: target } : { height: target };
  return ImageManipulator.manipulateAsync(uri, [{ resize }], {
    compress,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
}

/**
 * Makes the chosen photo a small JPEG (1280 px at most) and a 200 px copy for the conversation. Both are drawn
 * again from the picture alone, so where and when it was taken, the camera and the phone stay behind (the server
 * strips these too). Null when the phone can't read the file. `remove` are files to delete once it is done.
 */
export async function prepareChatPhoto(uri: string, remove: readonly string[] = []): Promise<ChatPhoto | null> {
  const made: string[] = [...remove];
  try {
    // Turns it the right way up and says how big it is.
    const probe = await ImageManipulator.manipulateAsync(uri, []);
    made.push(probe.uri);
    for (const attempt of ATTEMPTS) {
      const full = await redraw(probe.uri, probe.width, probe.height, attempt.side, attempt.compress);
      made.push(full.uri);
      if (!full.base64 || full.base64.length > MAX_CHARS) continue;
      const small = await redraw(full.uri, full.width, full.height, THUMBNAIL_SIDE, 0.6);
      made.push(small.uri);
      return small.base64 ? { base64: full.base64, thumbnail: `data:image/jpeg;base64,${small.base64}` } : null;
    }
    return null;
  } catch {
    return null;
  } finally {
    forget(made);
  }
}

/**
 * Asks for the camera or the library and returns the photo ready to send. Null when they changed their mind or
 * said no to the permission (both logged); `unreadable` when the phone couldn't read what they picked.
 */
export async function pickChatPhoto(source: PhotoSource): Promise<ChatPhoto | 'unreadable' | null> {
  if (!(await ensurePhotoPermission(source, 'recipe_chat.photo'))) return null;
  // No EXIF and no base64 from the picker: the picture is drawn again below.
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 1, exif: false };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const uri = result.canceled ? null : result.assets[0]?.uri;
  if (!uri) {
    logPickerCancelled(source, 'recipe_chat.photo');
    return null;
  }
  const photo = await prepareChatPhoto(uri, [uri]);
  if (!photo) {
    logPhotoUnreadable(source, 'recipe_chat.photo');
    return 'unreadable';
  }
  return photo;
}
