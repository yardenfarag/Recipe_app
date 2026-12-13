import { FunctionsHttpError } from '@supabase/supabase-js';

import type { RecipeAppliance } from '../appliances';
import { supabase, supabaseEndpoint } from './client';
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
  source_language?: string | null;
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

/**
 * PIN-206: with `onTakes`, the server keeps each take as soon as it is ready, and the app reads them from the start:
 * the first take is due at about 12 s, so reading from 6 s every 2 s shows it within about 2 s of being ready.
 */
export const REMIX_STREAM_READ_AFTER_MS = 6_000;
export const REMIX_STREAM_READ_EVERY_MS = 2_000;

/** How many takes the remix sheet asks for (PIN-204). The server makes at most this many. */
export const REMIX_TAKES = 3;

export interface TransformRecipeOptions {
  kitchenAutoApply?: boolean;
  /**
   * PIN-218, with `kitchenAutoApply`: the server translates the adapted recipe into this app language after answering,
   * and the saved copy takes it. For a recipe that is saved without being opened (opening one translates it).
   */
  translateTo?: string;
  /** PIN-204: ask for up to this many takes. Left out, the answer has only `recipe`, as before. */
  takes?: number;
  /** Defaults to REMIX_CLIENT_TIMEOUT_MS. */
  timeoutMs?: number;
  /**
   * PIN-206: called with the takes ready so far while the remix runs (only when asking for more than one), each time
   * the list grows or a take gets its appliances. The list only grows at the end. The promise still settles with the
   * whole answer; if that never comes, it settles with the takes seen so far.
   */
  onTakes?: (takes: RemixTake[]) => void;
}

/** Settles with `value` after `ms`, or never resolves anything else: for racing a promise that may hang. */
function after<T>(ms: number, value: T, timers: ReturnType<typeof setTimeout>[]): Promise<T> {
  return new Promise((resolve) => {
    timers.push(setTimeout(() => resolve(value), ms));
  });
}

/**
 * A `fetch` for the remix call and its kept-answer reads, or null to go through supabase-js. The phone app sets Expo's
 * fetch here: on iOS, React Native's networking sometimes stops sending and delivering requests while a remix runs
 * (4 Dec 2026: nothing left the phone for 90 s after the remix request, then everything went out at once when the
 * app came back to the foreground). Expo's fetch is a separate native path (PIN-204).
 */
export type RemixFetch = (
  url: string,
  init: { method: 'GET' | 'POST'; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

let remixFetch: RemixFetch | null = null;

export function setRemixFetch(fetchImpl: RemixFetch | null): void {
  remixFetch = fetchImpl;
}

/** How long to wait for the session before a direct call; it is read from device storage, so this is generous. */
const SESSION_READ_MS = 5_000;

/** Headers for a direct call as the signed-in user, or null when there is no session (or it can't be read in time). */
async function directHeaders(timers: ReturnType<typeof setTimeout>[]): Promise<Record<string, string> | null> {
  const endpoint = supabaseEndpoint();
  if (!endpoint) return null;
  const session = await Promise.race([
    supabase.auth.getSession().then(({ data }) => data.session).catch(() => null),
    after(SESSION_READ_MS, null, timers),
  ]);
  if (!session?.access_token) return null;
  return {
    apikey: endpoint.key,
    authorization: `Bearer ${session.access_token}`,
    'content-type': 'application/json',
    accept: 'application/json',
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** transform-recipe through `remixFetch`, answered like `supabase.functions.invoke` would be. */
async function invokeDirect(
  fetchImpl: RemixFetch,
  body: Record<string, unknown>,
  signal: AbortSignal,
  timers: ReturnType<typeof setTimeout>[],
): Promise<TransformRecipeResult> {
  const headers = await directHeaders(timers);
  const endpoint = supabaseEndpoint();
  if (!headers || !endpoint) return { status: 'failed', code: 'auth_required', message: 'Sign in to remix recipes.' };
  const res = await fetchImpl(`${endpoint.url}/functions/v1/transform-recipe`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });
  const json = parseJson(await res.text()) as (TransformRecipeResult & { error?: string }) | null;
  if (res.ok && json) return json;
  return {
    status: 'failed',
    message: json?.message ?? json?.error ?? 'Could not reach the recipe adaptation service. Please try again.',
    code: json?.code,
    token_balance: json?.token_balance,
    tokens_required: json?.tokens_required,
  };
}

type KeptRow = { response?: unknown; partial_takes?: unknown };

/** One read of the kept row; null when there is none yet or the read failed. */
async function readKeptRow(
  requestId: string,
  withTakes: boolean,
  signal: AbortSignal,
  timers: ReturnType<typeof setTimeout>[],
): Promise<KeptRow | null> {
  const columns = withTakes ? 'response,partial_takes' : 'response';
  if (remixFetch) {
    const headers = await directHeaders(timers);
    const endpoint = supabaseEndpoint();
    if (!headers || !endpoint) return null;
    const res = await remixFetch(
      `${endpoint.url}/rest/v1/remix_results?select=${columns}&request_id=eq.${encodeURIComponent(requestId)}`,
      { method: 'GET', headers, signal },
    );
    if (!res.ok) return null;
    const rows = parseJson(await res.text());
    return Array.isArray(rows) ? ((rows[0] as KeptRow | undefined) ?? null) : null;
  }
  const { data, error } = await supabase
    .from('remix_results')
    .select(columns)
    .eq('request_id', requestId)
    .abortSignal(signal)
    .maybeSingle();
  return error ? null : ((data as KeptRow | null) ?? null);
}

/** The takes kept so far, when the row has a list of them in the app's shape; null otherwise. */
export function partialTakesOf(value: unknown): RemixTake[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const valid = value.every((take) => {
    if (!take || typeof take !== 'object') return false;
    const { id, recipe } = take as { id?: unknown; recipe?: { ingredients?: unknown; instructions?: unknown } };
    return typeof id === 'string' && !!recipe && Array.isArray(recipe.ingredients) && Array.isArray(recipe.instructions);
  });
  return valid ? (value as RemixTake[]) : null;
}

/**
 * The row the server kept under this request id: the whole answer, or the takes so far (PIN-206). Null when there is
 * nothing yet, or the read failed or hung.
 */
async function keptRemix(
  requestId: string,
  withTakes: boolean,
  timers: ReturnType<typeof setTimeout>[],
): Promise<{ answer: TransformRecipeResult | null; takes: RemixTake[] | null } | null> {
  const controller = new AbortController();
  const read = (async () => {
    const row = await readKeptRow(requestId, withTakes, controller.signal, timers);
    if (!row) return null;
    const { response } = row;
    const answer =
      response && typeof response === 'object' && !Array.isArray(response) ? (response as unknown as TransformRecipeResult) : null;
    return { answer, takes: withTakes ? partialTakesOf(row.partial_takes) : null };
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
  const streaming = Boolean(options?.onTakes) && (options?.takes ?? 1) > 1;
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

  const body = {
    request_id: requestId,
    ...(variant !== 'custom' ? { variant } : {}),
    ...(instruction?.trim() ? { instruction: instruction.trim().slice(0, 400) } : {}),
    ...(options?.kitchenAutoApply ? { kitchen_auto_apply: true } : {}),
    ...(options?.translateTo ? { translate_to: options.translateTo } : {}),
    ...(options?.takes && options.takes > 1 ? { takes: Math.min(options.takes, REMIX_TAKES) } : {}),
    ...(streaming ? { stream: true } : {}),
    recipe: {
      title: recipe.title,
      servings: recipe.servings,
      ingredients: recipe.ingredients,
      instructions: recipe.instructions,
      calories: recipe.calories,
      ...(options?.translateTo ? { source_language: recipe.source_language } : {}),
    },
    recipe_id: recipe.id,
    original_url: recipe.original_url,
  };

  const call = (async (): Promise<TransformRecipeResult> => {
    if (remixFetch) {
      const direct = await invokeDirect(remixFetch, body, controller.signal, timers).catch(
        (): TransformRecipeResult => ({ status: 'failed', message: 'Could not reach the recipe adaptation service. Please try again.' }),
      );
      return controller.signal.aborted ? timedOut : direct;
    }
    const { data, error } = await supabase.functions.invoke<TransformRecipeResult>('transform-recipe', {
      signal: controller.signal,
      body,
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

  // Reads the kept row every few seconds once the answer is due, until the call or the timeout settles first. While
  // streaming (PIN-206), from the start and more often: it brings the takes so far, and then the whole answer.
  let takesSoFar: RemixTake[] = [];
  let takesSeen = '';
  const recovered = (async (): Promise<TransformRecipeResult> => {
    await after(streaming ? REMIX_STREAM_READ_AFTER_MS : REMIX_RECOVER_AFTER_MS, undefined, timers);
    while (!settled) {
      const kept = await keptRemix(requestId, streaming, timers);
      if (kept?.answer) return kept.answer;
      if (kept?.takes && !settled) {
        const seen = JSON.stringify(kept.takes);
        if (seen !== takesSeen && kept.takes.length >= takesSoFar.length) {
          takesSeen = seen;
          takesSoFar = kept.takes;
          try {
            options?.onTakes?.(kept.takes);
          } catch {
            // The caller's problem; the remix goes on.
          }
        }
      }
      await after(streaming ? REMIX_STREAM_READ_EVERY_MS : REMIX_RECOVER_EVERY_MS, undefined, timers);
    }
    return new Promise<TransformRecipeResult>(() => undefined);
  })();

  try {
    const result = await Promise.race([call, recovered, timeout]);
    // The whole answer never came (or the call failed late), but takes did: they passed the server's checks, and the
    // remix is already counted, so the cook keeps them.
    if (result.status !== 'ok' && takesSoFar.length > 0) {
      return { status: 'ok', ...(variant !== 'custom' ? { variant } : {}), recipe: takesSoFar[0].recipe, takes: takesSoFar };
    }
    return result;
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
