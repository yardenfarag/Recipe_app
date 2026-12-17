import type { SnapIntent } from "@/lib/snap/useSnap";

/**
 * The link someone wanted to import when they had no credits. Buying a pack leaves the site for Polar's checkout and
 * comes back as a fresh page, so the link waits in this tab's sessionStorage and is in the field again on return. It
 * stays in the browser: it is never part of the address Polar sends them back to.
 */

const KEY = "pinch.snapWaitingLink";
/** Long enough for a slow checkout; a link from hours ago would only be in the way. */
export const WAITING_LINK_MS = 60 * 60_000;

export type WaitingLink = { url: string; intent: SnapIntent };

export function rememberWaitingLink(userId: string, link: WaitingLink, now: number = Date.now()): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ ...link, userId, at: now }));
  } catch {
    // Storage blocked: they paste the link again.
  }
}

export function forgetWaitingLink(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}

/** The waiting link, if it is this account's and recent. */
export function readWaitingLink(userId: string, now: number = Date.now()): WaitingLink | null {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as
      | (Partial<WaitingLink> & { userId?: unknown; at?: unknown })
      | null;
    if (!stored || stored.userId !== userId || typeof stored.url !== "string" || typeof stored.at !== "number") return null;
    if (now - stored.at > WAITING_LINK_MS) return null;
    return { url: stored.url, intent: stored.intent === "invent" ? "invent" : "extract" };
  } catch {
    return null;
  }
}
