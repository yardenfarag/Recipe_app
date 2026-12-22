import { type Clarification, type ClarifyingQuestion, sanitizeClarifyingQuestions } from '../clarifyingQuestions';
import { ASK_WAIT_MS, cleanAsk } from '../askPinch';
import { importErrorDetails, importRequestIds, NO_RESPONSE_CODE, type ExtractionRequestContext, type ExtractResult } from './extractRecipe';
import { supabase } from './client';

/**
 * Ask Pinch (`ask-recipe`, PIN-65). The answer has invent-recipe's shape, so `snapOutcome` sorts a recipe, the credits
 * and the errors as it does for Guess; the ask-only answers are `needs_clarification` and the codes below.
 */
export type AskResult = Omit<ExtractResult, 'status'> & {
  status: ExtractResult['status'] | 'needs_clarification';
  /** Questions first (free): one round, at most 3, each with "Other" and "Surprise me" added by the app. */
  questions?: ClarifyingQuestion[];
  /** `ask_refused`: why, for the message (not_food, harmful, instructions_only, gibberish, cannabis, other_pet). */
  reason?: string;
  /** `ask_is_import`: a pasted link or recipe, to hand to the import instead. */
  import?: 'link' | 'text';
  /** `ask_cant_leave_out`: what kept the recipe from the cook (pet_food, baby_food, asked_without). Read by `askAnswer`. */
  problem?: unknown;
  /** `ask_cant_leave_out`: the ingredients it couldn't leave out, as the recipe named them. Read by `askAnswer`. */
  ingredients?: unknown;
};

/** The request-id key for an ask: the same words keep one id, so a retry is never charged twice. */
export function askRequestKey(ask: string): string {
  return `ask:${cleanAsk(ask).toLocaleLowerCase()}`;
}

/** Codes only Ask Pinch sends. Each is free. */
export const ASK_CODES = ['ask_refused', 'ask_is_import', 'not_enabled', 'ask_cant_leave_out'] as const;

/**
 * Sends an ask, or its answers on the second call (same ask, same request id). Never throws: a failure is a `failed`
 * result that keeps the request id, as imports do.
 */
export async function askRecipe(
  context: ExtractionRequestContext,
  ask: string,
  language: string,
  clarification?: { answers: Clarification[]; skipped: boolean },
): Promise<AskResult> {
  const text = cleanAsk(ask);
  const { requestId } = await importRequestIds(context, askRequestKey(text));
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), ASK_WAIT_MS);
  try {
    const { data, error } = await supabase.functions.invoke<AskResult>('ask-recipe', {
      body: { ask: text, request_id: requestId, language, ...(clarification ? { clarification } : {}) },
      signal: timeout.signal,
    });
    if (error) {
      const details = await importErrorDetails(error, 'Could not reach Ask Pinch. Please try again.');
      return { status: 'failed', platform: 'unknown', ...details, request_id: requestId };
    }
    if (!data || typeof data !== 'object') {
      return { status: 'failed', platform: 'unknown', message: 'No response from Ask Pinch.', code: NO_RESPONSE_CODE, request_id: requestId };
    }
    // From the server: only questions that are real choices reach the sheet.
    const questions = data.status === 'needs_clarification' ? sanitizeClarifyingQuestions(data.questions) : undefined;
    if (data.status === 'needs_clarification' && !questions?.length) {
      return { status: 'failed', platform: 'unknown', message: 'No response from Ask Pinch.', code: NO_RESPONSE_CODE, request_id: requestId };
    }
    return { ...data, ...(questions ? { questions } : {}), request_id: requestId };
  } catch {
    return { status: 'failed', platform: 'unknown', message: 'No response from Ask Pinch.', code: NO_RESPONSE_CODE, request_id: requestId };
  } finally {
    clearTimeout(timer);
  }
}
