import { FunctionsHttpError } from '@supabase/supabase-js';

import type { RecipeAppliance } from '../appliances';
import { supabase } from './client';
import { newSessionId } from '../interactionQueue';
import { RecipeVariantKey } from '../recipeVariants';
import { Ingredient, Instruction, RecipeNutrition } from '../../types/recipe';

export interface TransformedRecipePayload {
  ingredients: Ingredient[];
  instructions: Instruction[];
  servings: number;
  calories?: number;
  calories_reasoning?: string;
  /** PIN-80. null = no macros for the remixed recipe; absent = a server from before PIN-80. */
  nutrition?: RecipeNutrition | null;
  summary: string;
  /**
   * Present only when the remix changed the steps (ADR 017): the new list, or null if it could not
   * be analysed. Absent = keep the recipe's current appliances.
   */
  appliances?: RecipeAppliance[] | null;
}

/** One ingredient swap a take leads with, in the recipe's language (PIN-204). */
export interface RemixSwap {
  old: string;
  new: string;
}

/**
 * One take of a remix (PIN-204): for Vegan, say "Crispy tofu", "Seitan tenders" and "Cauliflower bites". Each one is
 * a full recipe that passed the remix's rule check on the server.
 */
export interface RemixTake {
  /** Unique within one answer ("t1", "t2"…), for keys and analytics. */
  id: string;
  /** A short name for the take, two to four words. */
  name: string;
  /** One or two sentences on what changed. Never claims a change the recipe doesn't have. */
  summary: string;
  /** Up to four swaps, most important first. */
  key_swaps: RemixSwap[];
  recipe: TransformedRecipePayload;
}

export type TransformRecipeStatus = 'ok' | 'failed';

export interface TransformRecipeResult {
  status: TransformRecipeStatus;
  variant?: RecipeVariantKey;
  /** The first take, for apps from before PIN-204 and for kitchen auto-apply. */
  recipe?: TransformedRecipePayload;
  /** PIN-204: present when the request asked for `takes`; 1 to 3 of them, best first. */
  takes?: RemixTake[];
  message?: string;
  /** `client_timeout`: no answer within the client's limit (the request may still finish on the server). */
  code?: 'auth_required' | 'recipe_limit' | 'daily_limit' | 'metering_error' | 'client_timeout' | string;
  tokens_charged?: number;
  token_balance?: number | null;
  tokens_required?: number;
  remix_limit?: number;
}

export interface TransformRecipeRequest {
  title: string;
  servings: number;
  ingredients: Ingredient[];
  instructions: Instruction[];
  calories?: number;
  id?: string;
  original_url?: string;
}

async function invokeErrorMessage(error: unknown): Promise<{
  message: string;
  code?: string;
  token_balance?: number | null;
  tokens_required?: number;
}> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as TransformRecipeResult & { error?: string };
      if (body.message || body.error) {
        return {
          message: body.message ?? body.error ?? 'Request failed',
          code: body.code,
          token_balance: body.token_balance,
          tokens_required: body.tokens_required,
        };
      }
    } catch {
      // Fall through.
    }
  }

  if (error instanceof Error && error.message && !error.message.includes('non-2xx')) {
    return { message: error.message };
  }

  return { message: 'Could not reach the recipe adaptation service. Please try again.' };
}

/**
 * How long the app waits for a remix before giving up. The server answers within about 30 s once a take is ready, and
 * stops at 55 s, so a healthy answer comes well within this (PIN-204).
 */
export const REMIX_CLIENT_TIMEOUT_MS = 75_000;

/**
 * When to start looking for the kept answer, and how often. On iOS the answer sometimes never reaches the app although
 * the server sent it (4 Dec 2026), so the app doesn't depend on that one response: the server keeps every answer under
 * the request id, and the app reads it with short requests of its own (PIN-204).
 */
export const REMIX_RECOVER_AFTER_MS = 20_000;
export const REMIX_RECOVER_EVERY_MS = 4_000;
/** One read of the kept answer; a read can get lost the same way, so each has its own limit. */
const REMIX_RECOVER_READ_MS = 6_000;

/** How many takes the remix sheet asks for (PIN-204). The server makes at most this many. */
export const REMIX_TAKES = 3;

export interface TransformRecipeOptions {
  kitchenAutoApply?: boolean;
  /** PIN-204: ask for up to this many takes. Left out, the answer has only `recipe`, as before. */
  takes?: number;
  /** Defaults to REMIX_CLIENT_TIMEOUT_MS. */
  timeoutMs?: number;
}

/** Settles with `value` after `ms`, or never resolves anything else: for racing a promise that may hang. */
function after<T>(ms: number, value: T, timers: ReturnType<typeof setTimeout>[]): Promise<T> {
  return new Promise((resolve) => {
    timers.push(setTimeout(() => resolve(value), ms));
  });
}

/** The answer the server kept under this request id, or null when there is none yet (or the read failed or hung). */
async function keptRemixAnswer(requestId: string, timers: ReturnType<typeof setTimeout>[]): Promise<TransformRecipeResult | null> {
  const controller = new AbortController();
  const read = (async () => {
    const { data, error } = await supabase
      .from('remix_results')
      .select('response')
      .eq('request_id', requestId)
      .abortSignal(controller.signal)
      .maybeSingle();
    const response = data?.response;
    if (error || !response || typeof response !== 'object' || Array.isArray(response)) return null;
    return response as unknown as TransformRecipeResult;
  })().catch(() => null);
  const result = await Promise.race([read, after(REMIX_RECOVER_READ_MS, null, timers)]);
  if (result === null) controller.abort();
  return result;
}

/** Asks the model to adapt a full recipe for a dietary/lifestyle variant or free-text request. */
export async function transformRecipe(
  variant: RecipeVariantKey | 'custom',
  recipe: TransformRecipeRequest,
  instruction?: string,
  options?: TransformRecipeOptions,
): Promise<TransformRecipeResult> {
  const timeoutMs = options?.timeoutMs ?? REMIX_CLIENT_TIMEOUT_MS;
  const requestId = newSessionId();
  const controller = new AbortController();
  const timers: ReturnType<typeof setTimeout>[] = [];
  let settled = false;
  const timedOut: TransformRecipeResult = {
    status: 'failed',
    code: 'client_timeout',
    message: 'The remix took too long. Try again.',
  };
  // A race as well as the abort signal: on 2 and 4 Dec a remix sat on the spinner after the server had answered
  // (PIN-204), so the app never depends on invoke settling by itself.
  const timeout = after(timeoutMs, timedOut, timers);

  const call = (async (): Promise<TransformRecipeResult> => {
    const { data, error } = await supabase.functions.invoke<TransformRecipeResult>('transform-recipe', {
      signal: controller.signal,
      body: {
        request_id: requestId,
        ...(variant !== 'custom' ? { variant } : {}),
        ...(instruction?.trim() ? { instruction: instruction.trim().slice(0, 400) } : {}),
        ...(options?.kitchenAutoApply ? { kitchen_auto_apply: true } : {}),
        ...(options?.takes && options.takes > 1 ? { takes: Math.min(options.takes, REMIX_TAKES) } : {}),
        recipe: {
          title: recipe.title,
          servings: recipe.servings,
          ingredients: recipe.ingredients,
          instructions: recipe.instructions,
          calories: recipe.calories,
        },
        recipe_id: recipe.id,
        original_url: recipe.original_url,
      },
    });

    if (controller.signal.aborted) return timedOut;

    if (error) {
      const details = await invokeErrorMessage(error);
      return {
        status: 'failed',
        message: details.message,
        code: details.code,
        token_balance: details.token_balance,
        tokens_required: details.tokens_required,
      };
    }

    return data ?? { status: 'failed', message: 'No response from the recipe adaptation service.' };
  })();

  // Reads the kept answer every few seconds once the answer is due, until the call or the timeout settles first.
  const recovered = (async (): Promise<TransformRecipeResult> => {
    await after(REMIX_RECOVER_AFTER_MS, undefined, timers);
    while (!settled) {
      const kept = await keptRemixAnswer(requestId, timers);
      if (kept) return kept;
      await after(REMIX_RECOVER_EVERY_MS, undefined, timers);
    }
    return new Promise<TransformRecipeResult>(() => undefined);
  })();

  try {
    return await Promise.race([call, recovered, timeout]);
  } finally {
    settled = true;
    for (const t of timers) clearTimeout(t);
  }
}

/**
 * The takes in an answer. A server from before PIN-204 (or a one-take request) sends only `recipe`; that becomes a
 * single take named after nothing, so the apps have one shape to show.
 */
export function remixTakes(result: TransformRecipeResult): RemixTake[] {
  if (result.status !== 'ok') return [];
  if (result.takes?.length) return result.takes;
  if (!result.recipe) return [];
  return [{ id: 't1', name: '', summary: result.recipe.summary, key_swaps: [], recipe: result.recipe }];
}
