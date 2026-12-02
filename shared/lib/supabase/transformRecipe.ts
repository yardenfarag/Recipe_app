import { FunctionsHttpError } from '@supabase/supabase-js';

import type { RecipeAppliance } from '../appliances';
import { supabase } from './client';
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
 * How long the app waits for a remix before giving up. The server's own calls stop at 35 s each, and a take that
 * fails the rule check gets one repair, so a healthy answer comes well within this (PIN-204).
 */
export const REMIX_CLIENT_TIMEOUT_MS = 90_000;

/** How many takes the remix sheet asks for (PIN-204). The server makes at most this many. */
export const REMIX_TAKES = 3;

export interface TransformRecipeOptions {
  kitchenAutoApply?: boolean;
  /** PIN-204: ask for up to this many takes. Left out, the answer has only `recipe`, as before. */
  takes?: number;
  /** Defaults to REMIX_CLIENT_TIMEOUT_MS. */
  timeoutMs?: number;
}

/** Asks the model to adapt a full recipe for a dietary/lifestyle variant or free-text request. */
export async function transformRecipe(
  variant: RecipeVariantKey | 'custom',
  recipe: TransformRecipeRequest,
  instruction?: string,
  options?: TransformRecipeOptions,
): Promise<TransformRecipeResult> {
  const timeoutMs = options?.timeoutMs ?? REMIX_CLIENT_TIMEOUT_MS;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut: TransformRecipeResult = {
    status: 'failed',
    code: 'client_timeout',
    message: 'The remix took too long. Try again.',
  };
  // A race as well as the abort signal: on 2 Dec a remix sat on the spinner after the server had answered
  // (PIN-204), so the app must never depend on invoke settling by itself.
  const timeout = new Promise<TransformRecipeResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(timedOut);
    }, timeoutMs);
  });

  const call = (async (): Promise<TransformRecipeResult> => {
    const { data, error } = await supabase.functions.invoke<TransformRecipeResult>('transform-recipe', {
      signal: controller.signal,
      body: {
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

  try {
    return await Promise.race([call, timeout]);
  } finally {
    clearTimeout(timer);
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
