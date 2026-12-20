/**
 * The photo in a Pinchat question (PIN-245, ADR 046).
 *
 * Both apps draw the photo again before they send it, which already leaves the camera's data behind. This is the
 * second lock: only a JPEG is taken, and every part of the file that can hold where or when it was taken (EXIF, XMP,
 * IPTC, comments) is cut out here before a model, or a report, gets it. The picture itself is untouched.
 */
import { HttpError } from '../core/httpError.ts';
import { bytesToBase64, photoBytes, sniffPhotoMime } from '../pantry/photoInput.ts';

/** Base64 characters. The apps send a 1280px JPEG: 0.1–0.4 MB, so about 0.6M characters at most. */
export const MAX_CHAT_PHOTO_BASE64_CHARS = 1_400_000;
/** Below this it is a few hundred pixels at most: nothing to see. */
const MIN_CHAT_PHOTO_BASE64_CHARS = 2_000;

export type ChatPhoto = { base64: string; mime: 'image/jpeg' };

export const invalidChatPhoto = new HttpError(400, 'invalid_photo', "Couldn't read this photo. Try another one.");

/**
 * A JPEG without its metadata. Kept: the picture, JFIF (APP0), the colour profile (APP2) and Adobe's colour note
 * (APP14), which decoders need. Dropped: every other APPn block (EXIF and XMP are APP1, IPTC is APP13) and comments.
 * Null when the bytes are not a well-formed JPEG.
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const out = new Uint8Array(bytes.length);
  out.set([0xff, 0xd8], 0);
  let write = 2;
  let read = 2;
  while (read < bytes.length) {
    if (bytes[read] !== 0xff) return null;
    // Fill bytes before a marker are allowed.
    while (read < bytes.length && bytes[read] === 0xff) read += 1;
    if (read >= bytes.length) return null;
    const marker = bytes[read];
    read += 1;
    if (marker === 0xd9) return null; // The end before any picture.
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8) || marker === 0x01) return null;
    if (read + 2 > bytes.length) return null;
    const length = (bytes[read] << 8) | bytes[read + 1];
    if (length < 2 || read + length > bytes.length) return null;
    if (marker === 0xda) {
      // Start of scan: the picture data runs to the end of the file. Copied as it is.
      out.set([0xff, marker], write);
      write += 2;
      out.set(bytes.subarray(read), write);
      write += bytes.length - read;
      return out.subarray(0, write);
    }
    const app = marker >= 0xe0 && marker <= 0xef;
    const keep = app ? marker === 0xe0 || marker === 0xe2 || marker === 0xee : marker !== 0xfe;
    if (keep) {
      out.set([0xff, marker], write);
      write += 2;
      out.set(bytes.subarray(read, read + length), write);
      write += length;
    }
    read += length;
  }
  return null; // No picture data.
}

/** A photo as raw base64 or a data URL: a JPEG, checked by its bytes and without its metadata. Throws `invalid_photo`. */
export function parseChatPhoto(raw: unknown): ChatPhoto {
  if (typeof raw !== 'string') throw invalidChatPhoto;
  const trimmed = raw.trim();
  const base64 = (trimmed.match(/^data:[^;,]*;base64,(.*)$/s)?.[1] ?? trimmed).replace(/\s/g, '');
  if (base64.length < MIN_CHAT_PHOTO_BASE64_CHARS || base64.length > MAX_CHAT_PHOTO_BASE64_CHARS) throw invalidChatPhoto;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw invalidChatPhoto;
  if (sniffPhotoMime(base64) !== 'image/jpeg') throw invalidChatPhoto;
  let clean: Uint8Array | null;
  try {
    clean = stripJpegMetadata(photoBytes(base64));
  } catch {
    clean = null;
  }
  if (!clean) throw invalidChatPhoto;
  return { base64: bytesToBase64(clean), mime: 'image/jpeg' };
}
