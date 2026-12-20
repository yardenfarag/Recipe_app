/**
 * What is handed to the Snap page (/add): a link to import, a photo or PDF, or an ask for Ask Pinch. Held in memory for
 * the one navigation, because a file can't travel in an address. The Snap page takes it once, when it opens or, if it
 * is open already, at once.
 */
export type SnapHandoff = { url: string } | { file: File } | { ask: string };

let pending: SnapHandoff | null = null;
let snapPage: (() => void) | null = null;

export function handToSnap(handoff: SnapHandoff): void {
  pending = handoff;
  snapPage?.();
}

/** The open Snap page listens here: going to /add from /add opens nothing new. Returns how to stop. */
export function onSnapHandoff(take: () => void): () => void {
  snapPage = take;
  return () => {
    if (snapPage === take) snapPage = null;
  };
}

/** The waiting link or file, if any. Taking it clears it, so a later visit to /add starts empty. */
export function takeSnapHandoff(): SnapHandoff | null {
  const taken = pending;
  pending = null;
  return taken;
}
