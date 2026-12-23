/**
 * A photo Snap turned away because it shows a fridge or a cupboard, handed to the pantry scan (/pantry/scan). Held in
 * memory for the one navigation, so its file address never goes through a route. The scan takes it once.
 */
let pending: string | null = null;

export function handToPantryScan(uri: string): void {
  pending = uri;
}

/** The waiting photo, if any. Taking it clears it, so a later scan starts empty. */
export function takePantryScanHandoff(): string | null {
  const taken = pending;
  pending = null;
  return taken;
}
