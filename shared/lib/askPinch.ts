import type { ClarifyingQuestion } from './clarifyingQuestions';
import { snapOutcome } from './snapOutcome';
import type { AskResult } from './supabase/askRecipe';
import { extractionOutcomeIsUncertain, type ExtractResult } from './supabase/extractRecipe';
export { askSources, recipeIsAsked } from './askSources';

/**
 * Ask Pinch in the apps (PIN-65, ADR 045): what both apps decide the same way about an ask and its recipe. The server
 * is `ask-recipe` (supabase/functions/_shared/recipes/askPinch.ts).
 */

/** The ask box takes this many characters, as the server does (askRead.ts). Longer text is offered to the import. */
export const MAX_ASK_CHARS = 200;
/** The counter shows from here. */
export const ASK_COUNTER_FROM = 150;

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

/**
 * Where an ask stopped without a recipe. Each one is free, except `unsure`: the answer never arrived, so a credit may
 * have been used. The same ask again keeps its request id, so it isn't charged twice.
 */
export type AskStop =
  | { kind: 'refused'; reason?: string }
  | { kind: 'cantLeaveOut'; problem: LeftInProblem; ingredients: string[] }
  | { kind: 'link'; url: string }
  | { kind: 'pasted' }
  | { kind: 'credits' }
  | { kind: 'daily' }
  | { kind: 'notEnabled' }
  | { kind: 'failed' }
  | { kind: 'unsure' };

/** Why a written recipe was kept from the cook (askChecks.ts): food bad for a pet, not for a baby, or left out by the ask. */
export const LEFT_IN_PROBLEMS = ['pet_food', 'baby_food', 'asked_without'] as const;
export type LeftInProblem = (typeof LEFT_IN_PROBLEMS)[number];

/** At most this many ingredients are named, as the server sends. */
const MAX_LEFT_IN = 3;

/**
 * `ask_cant_leave_out` as a stop, or undefined when it names no ingredient (the generic failure says the rest). An
 * unknown problem reads as left out by the ask, the one message that fits any cook.
 */
export function cantLeaveOutStop(result: Pick<AskResult, 'problem' | 'ingredients'>): AskStop | undefined {
  const ingredients = (Array.isArray(result.ingredients) ? result.ingredients : [])
    .filter((name): name is string => typeof name === 'string')
    .map((name) => name.trim())
    .filter(Boolean)
    .slice(0, MAX_LEFT_IN);
  if (!ingredients.length) return undefined;
  const problem = LEFT_IN_PROBLEMS.find((kind) => kind === result.problem) ?? 'asked_without';
  return { kind: 'cantLeaveOut', problem, ingredients };
}

export type AskState =
  | { phase: 'idle' }
  | { phase: 'working'; step: AskStep; importing: boolean }
  | { phase: 'questions'; questions: ClarifyingQuestion[] }
  | { phase: 'stopped'; stop: AskStop };

/** Sorts what ask-recipe answered into the next state, or "recipe" when the answer is a recipe to open. */
export function askAnswer(result: AskResult): AskState | 'recipe' {
  if (result.status === 'needs_clarification' && result.questions?.length) return { phase: 'questions', questions: result.questions };
  if (result.code === 'ask_refused') return { phase: 'stopped', stop: { kind: 'refused', reason: result.reason } };
  if (result.code === 'ask_cant_leave_out') {
    const stop = cantLeaveOutStop(result);
    if (stop) return { phase: 'stopped', stop };
  }
  if (result.code === 'ask_is_import') return { phase: 'stopped', stop: { kind: 'pasted' } };
  if (result.code === 'not_enabled') return { phase: 'stopped', stop: { kind: 'notEnabled' } };
  if (result.code === 'daily_limit') return { phase: 'stopped', stop: { kind: 'daily' } };
  const outcome = snapOutcome(result as ExtractResult, false);
  if (outcome.kind === 'credits') return { phase: 'stopped', stop: { kind: 'credits' } };
  if (outcome.kind === 'preview') return 'recipe';
  return { phase: 'stopped', stop: askFailure(result.code) };
}

/** A failure the server settled (nothing was charged), or one it may have charged for. */
export function askFailure(code: string | undefined): { kind: 'failed' } | { kind: 'unsure' } {
  return extractionOutcomeIsUncertain(code) ? { kind: 'unsure' } : { kind: 'failed' };
}

/** The message key for a stop that can be tried again. */
export const ASK_FAILURE_KEYS = { failed: 'ask.failed', unsure: 'ask.unsure' } as const;

/** The message key for what couldn't be left out. It takes `{{items}}`. */
export const ASK_LEFT_IN_KEYS: Record<LeftInProblem, string> = {
  pet_food: 'ask.leftInPet',
  baby_food: 'ask.leftInBaby',
  asked_without: 'ask.leftInAsked',
};

/** The message key for a refusal's reason. */
export const ASK_REFUSED_KEYS: Record<string, string> = {
  not_food: 'ask.refusedNotFood',
  harmful: 'ask.refusedHarmful',
  instructions_only: 'ask.refusedInstructions',
  gibberish: 'ask.refusedGibberish',
  cannabis: 'ask.refusedCannabis',
  other_pet: 'ask.refusedOtherPet',
};

export const ASK_STEP_KEYS: Record<AskStep, string> = {
  read: 'ask.stepRead',
  search: 'ask.stepSearch',
  write: 'ask.stepWrite',
  draw: 'ask.stepDraw',
};
