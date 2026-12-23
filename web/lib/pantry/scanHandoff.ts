/**
 * A photo Snap turned away because it shows a fridge or a cupboard, handed to the pantry scan (/pantry/scan). Held in
 * memory for the one navigation, because a file can't travel in an address. The scan takes it once.
 */
let pending: File | null = null;

export function handToPantryScan(photo: File): void {
  pending = photo;
}

/** The waiting photo, if any. Taking it clears it, so a later scan starts empty. */
export function takePantryScanHandoff(): File | null {
  const taken = pending;
  pending = null;
  return taken;
}

/** A photo that only exists as base64 (it came from the phone), as a file. */
export function photoFile(base64: string, mimeType: string): File {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new File([bytes], "photo.jpg", { type: mimeType });
}
