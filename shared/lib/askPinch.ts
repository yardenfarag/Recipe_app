import type { AskSource } from '../types/recipe';

/**
 * Ask Pinch in the apps (PIN-65, ADR 045): what both apps decide the same way about an ask and its recipe. The server
 * is `ask-recipe` (supabase/functions/_shared/recipes/askPinch.ts).
 */

/** The ask box takes this many characters, as the server does. */
export const MAX_ASK_CHARS = 500;
/** The counter shows from here. */
export const ASK_COUNTER_FROM = 400;

/** Who sees Ask: admins until Yarden turns it on for everyone (the same switch as the server's ASK_PINCH_ACCESS). */
export function askPinchVisible(opts: { isAdmin: boolean; access: string | undefined }): boolean {
  const access = opts.access?.trim().toLowerCase();
  if (access === 'off') return false;
  return access === 'everyone' || opts.isAdmin;
}

/** A link alone goes to the link import, before any model call (ADR 045). The server checks the same. */
export function askIsLink(ask: string): boolean {
  return /^(https?:\/\/|www\.)\S+$/i.test(ask.trim());
}

/** What an ask may be sent as: trimmed, and not empty. */
export function cleanAsk(ask: string): string {
  return Array.from(ask.trim()).slice(0, MAX_ASK_CHARS).join('');
}

const MAX_SITE = 100;

/**
 * The sites an Ask recipe was written from, as the recipe stores them (`inspired_by`), or null when it is not an Ask
 * recipe. It comes from the database or the server, so anything that isn't an https link with a site name is dropped.
 */
export function askSources(recipe: { inspired_by?: unknown } | null | undefined): AskSource[] | null {
  const raw = recipe?.inspired_by;
  if (!Array.isArray(raw)) return null;
  const sources: AskSource[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { site, url } = item as Record<string, unknown>;
    if (typeof site !== 'string' || typeof url !== 'string' || !/^https:\/\//.test(url)) continue;
    const name = site.trim().slice(0, MAX_SITE);
    if (name) sources.push({ site: name, url });
    if (sources.length >= 3) break;
  }
  return sources;
}

/** An Ask Pinch recipe: it has `inspired_by`, even an empty one. Guess the recipe has none. */
export function recipeIsAsked(recipe: { inspired_by?: unknown } | null | undefined): boolean {
  return askSources(recipe) !== null;
}

/** The progress steps the wait shows, in order (PIN-211: a checklist, no streaming). */
export const ASK_STEPS = ['read', 'search', 'write', 'draw'] as const;
export type AskStep = (typeof ASK_STEPS)[number];

/** Seconds into the wait when each step shows as started. The server doesn't stream, so these follow its usual times. */
const STEP_STARTS: Record<AskStep, number> = { read: 0, search: 2, write: 8, draw: 35 };

/** The step to show as under way after `seconds` of waiting. */
export function askStepAt(seconds: number): AskStep {
  let current: AskStep = 'read';
  for (const step of ASK_STEPS) if (seconds >= STEP_STARTS[step]) current = step;
  return current;
}

/** How long the app waits for an answer: past the server's worst case (about 120 s), under its 150 s limit. */
export const ASK_WAIT_MS = 150_000;
