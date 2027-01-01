import { FunctionsHttpError } from '@supabase/supabase-js';

import type { ExtractedRecipe, Recipe, RecipeTranslationContent } from '../../types/recipe';
import { readImportEvent, sendImportStream, type ImportProgress, type StreamFetch } from './importStream';
import { supabase } from './client';

export type { ExtractedRecipe, ImportProgress };

export type ExtractStatus = 'full' | 'partial' | 'failed' | 'coming_soon';

/**
 * The recipe in the app's language, made by the import before it answered (PIN-252), or why there is none: the import
 * still succeeded then, and the recipe opens in its own language. `recipe` is the translation of the text exactly as it
 * came, so it doesn't fit a recipe changed since (adapted to the cook's kitchen).
 */
export type ImportTranslation =
  | { status: 'ok'; language: string; translation_version?: number | null; recipe: RecipeTranslationContent }
  | { status: 'failed'; language: string; code?: string };

export interface ExtractResult {
  status: ExtractStatus;
  /**
   * What was imported. `text` is a written recipe (ADR 032); its recipe itself is saved as a written one, with
   * platform `unknown` and extraction_source `manual`.
   */
  platform: 'youtube' | 'instagram' | 'tiktok' | 'facebook' | 'pinterest' | 'web' | 'photo' | 'text' | 'unknown';
  /** Unsaved extraction, or a full saved recipe when `cached` is true. */
  recipe?: ExtractedRecipe | Recipe;
  message?: string;
  /** True when the URL was already in the user's library — no extraction ran. */
  cached?: boolean;
  /** True when the recipe came from the Cooking Hub cache (unsaved, no credit). */
  from_hub?: boolean;
  code?:
    | 'subscription_required'
    | 'monthly_limit'
    | 'guest_limit'
    | 'guest_id_required'
    | 'metering_error'
    | 'video_too_long'
    | 'insufficient_credits'
    | 'insufficient_tokens'
    | 'compensation_pending'
    | 'not_food'
    | 'looks_like_dish'
    | 'no_recipe'
    | 'daily_limit'
    | 'gate_unavailable'
    | 'invalid_url'
    /** No JSON answer (504, network error): the charge is unknown, so the request id is kept. */
    | 'no_response'
    /** The import ran out of time; the credit was refunded and a retry is fine. */
    | 'extraction_timeout'
    /** PDF imports (PIN-72). None of these charge, and none offer Guess the recipe. */
    | 'pdf_no_recipe'
    | 'pdf_too_large'
    | 'pdf_too_many_pages'
    | 'pdf_unreadable'
    /** Refunded, like extraction_timeout. */
    | 'pdf_timed_out'
    /** Written-recipe imports (ADR 032), turned away before anything is charged. */
    | 'text_too_short'
    | 'text_too_long'
    | string;
  tokens_charged?: number;
  guest_extracts_remaining?: number | null;
  extracts_remaining?: number | null;
  free_extracts_remaining?: number | null;
  monthly_extracts_remaining?: number | null;
  subscription_status?: string | null;
  purchased_credits?: number | null;
  total_credits?: number | null;
  /** Client-side idempotency key; acknowledged only after durable handling. */
  request_id?: string;
  /** With `not_food` on a photo: it shows the inside of a fridge, freezer or cupboard, so offer the pantry scan. */
  kitchen_place?: string;
  /** With `not_food`: it is something made for the body or the home (a body scrub, soap), so say that. */
  not_eaten?: boolean;
  /** Food-gate dish name when extract should hand off to invent. */
  dish_guess?: string;
  /** Only when the app asked the import to wait for a translation (`waitForTranslation`) and the recipe needed one. */
  translation?: ImportTranslation;
}

/**
 * What each app supplies to an import call: the request id store (shared/lib/extractionRequestId.ts, with the
 * app's storage), the language the app is in and, on mobile, the install id that meters guests. The web app has no
 * guests, so it leaves that out.
 */
export interface ExtractionRequestContext {
  getOrCreateRequestId: (key: string) => Promise<string>;
  /** The app's language now: a recipe that isn't on the Hub is translated only into this one (PIN-205). */
  getAppLanguage: () => string | undefined;
  getGuestInstallId?: () => Promise<string>;
  /** A fetch that hands an answer over as it arrives, for `onProgress`. Without one, imports answer once, at the end. */
  streamFetch?: StreamFetch;
}

export type ExtractOptions = {
  forceExtract?: boolean;
  /** Called as the import moves on (PIN-200). It may never be called: the wait then follows an estimate. */
  onProgress?: (progress: ImportProgress) => void;
  /**
   * The cook is watching the wait and the recipe opens as it comes: a recipe in another language is translated into
   * the app's before the answer, on the same wait (PIN-252). Leave it out when the text is about to change (the cook's
   * kitchen is applied to new recipes) or nobody waits (a batch).
   */
  waitForTranslation?: boolean;
};

/** The request-id key for a photo Snap. A photo has no URL, so its size and first characters stand in. */
export function photoRequestKey(imageBase64: string): string {
  return `photo:${imageBase64.length}:${imageBase64.slice(0, 64)}`;
}

/**
 * The request-id key for a PDF. Every PDF's base64 starts the same way (`JVBERi0x`, which is `%PDF-1`), so its middle
 * and its end stand in for it: the end holds the file's own cross-reference offset.
 */
export function pdfRequestKey(pdfBase64: string): string {
  const middle = Math.floor(pdfBase64.length / 2);
  return `pdf:${pdfBase64.length}:${pdfBase64.slice(middle, middle + 48)}:${pdfBase64.slice(-48)}`;
}

/** The largest PDF the server takes (supabase/functions/_shared/extraction/pdfRecipe.ts), checked before sending. */
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/**
 * The bounds of a written recipe the server reads (supabase/functions/_shared/extraction/textRecipe.ts), counted after
 * trimming, in JavaScript `length`. Outside them `extractRecipeFromText` answers without calling the server.
 */
export const MIN_RECIPE_TEXT_CHARS = 40;
export const MAX_RECIPE_TEXT_CHARS = 20_000;

/**
 * The request-id key for a written recipe. Two messages can share a length and an opening line ("Ingredients:"), so
 * a hash of the whole text (FNV-1a, 32-bit) keys them apart. Trimmed first, as the server reads it.
 */
export function textRequestKey(text: string): string {
  const trimmed = text.trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `text:${trimmed.length}:${hash.toString(16).padStart(8, '0')}`;
}

/** The request-id key for Guess the recipe from a photo. */
export function inventPhotoRequestKey(imageBase64: string): string {
  return `invent-photo:${imageBase64.length}:${imageBase64.slice(0, 64)}`;
}

/** The request-id key for Guess the recipe from a link. */
export function inventUrlRequestKey(url: string): string {
  return `invent:${url}`;
}

/** The fields an error response carries back, for the result. */
export type FunctionErrorDetails = {
  message: string;
  code?: string;
  guest_extracts_remaining?: number | null;
  extracts_remaining?: number | null;
  free_extracts_remaining?: number | null;
  monthly_extracts_remaining?: number | null;
  subscription_status?: string | null;
  purchased_credits?: number | null;
  total_credits?: number | null;
};

/**
 * The function gave no JSON answer: a 504, a network error, a worker that was stopped. Whether it charged is
 * unknown, so the request id is kept and a retry reuses it.
 */
export const NO_RESPONSE_CODE = 'no_response';

/**
 * Reads an Edge Function error into its message, code and credit fields. Without a JSON answer the code is
 * `no_response` and the message is `fallback`, never the client library's own text ("Failed to send a request…").
 */
export async function importErrorDetails(error: unknown, fallback: string): Promise<FunctionErrorDetails> {
  if (error instanceof FunctionsHttpError) {
    try {
      return errorBodyDetails(await error.context.json(), fallback);
    } catch {
      // No JSON answer: fall through.
    }
  }

  return { message: fallback, code: NO_RESPONSE_CODE };
}

/** The same, from an error answer's JSON body. */
function errorBodyDetails(answer: unknown, fallback: string): FunctionErrorDetails {
  const body = (answer ?? {}) as ExtractResult & { error?: string };
  if (!body.message && !body.error) return { message: fallback, code: NO_RESPONSE_CODE };
  return {
    message: body.message ?? body.error ?? 'Request failed',
    code: body.code,
    guest_extracts_remaining: body.guest_extracts_remaining,
    extracts_remaining: body.extracts_remaining,
    free_extracts_remaining: body.free_extracts_remaining,
    monthly_extracts_remaining: body.monthly_extracts_remaining,
    subscription_status: body.subscription_status,
    purchased_credits: body.purchased_credits,
    total_credits: body.total_credits,
  };
}

/**
 * True when a retry must reuse the same request id to avoid a second charge. `extraction_timeout` is not one of
 * these: the server refunded it, so a retry is a new import.
 */
export function extractionOutcomeIsUncertain(code?: string): boolean {
  return code === 'compensation_pending' || code === 'metering_error' || code === NO_RESPONSE_CODE;
}

/** The request body's ids: always the request id, and the guest install id where the app has one. */
export async function importRequestIds(
  context: ExtractionRequestContext,
  key: string,
): Promise<{ requestId: string; ids: Record<string, string> }> {
  const guestInstallId = context.getGuestInstallId ? await context.getGuestInstallId() : undefined;
  const requestId = await context.getOrCreateRequestId(key);
  return {
    requestId,
    ids: {
      ...(guestInstallId ? { guest_install_id: guestInstallId } : {}),
      request_id: requestId,
    },
  };
}

/** An extraction's request ids, the app's language for its translation, and whether the answer waits for that. */
async function extractRequestFields(
  context: ExtractionRequestContext,
  key: string,
  opts?: Pick<ExtractOptions, 'waitForTranslation'>,
): Promise<{ requestId: string; ids: Record<string, string | boolean> }> {
  const { requestId, ids } = await importRequestIds(context, key);
  const appLanguage = context.getAppLanguage();
  if (!appLanguage) return { requestId, ids };
  return {
    requestId,
    ids: { ...ids, app_language: appLanguage, ...(opts?.waitForTranslation ? { wait_for_translation: true } : {}) },
  };
}

/**
 * Sends a social URL to the `extract-recipe` Edge Function and returns the
 * structured result. Does not persist — the caller decides where to save
 * (local guest store or Supabase) per ADR 002.
 */
export async function extractRecipe(
  context: ExtractionRequestContext,
  url: string,
  opts?: ExtractOptions,
): Promise<ExtractResult> {
  const { requestId, ids } = await extractRequestFields(context, url, opts);
  return invokeImport('extract-recipe', requestId, {
    url,
    ...ids,
    ...(opts?.forceExtract ? { force_extract: true } : {}),
  }, progressOf(context, opts));
}

/**
 * Sends a recipe photo (base64) to `extract-recipe`. Same credits as a URL Snap.
 */
export async function extractRecipeFromImage(
  context: ExtractionRequestContext,
  imageBase64: string,
  mimeType = 'image/jpeg',
  opts?: ExtractOptions,
): Promise<ExtractResult> {
  const { requestId, ids } = await extractRequestFields(context, photoRequestKey(imageBase64), opts);
  return invokeImport('extract-recipe', requestId, {
    image_base64: imageBase64,
    image_mime: mimeType,
    ...ids,
    ...(opts?.forceExtract ? { force_extract: true } : {}),
  }, progressOf(context, opts));
}

/**
 * Sends a PDF (base64) to `extract-recipe` (PIN-72). One recipe per PDF, one credit, like a photo. There is no
 * Guess the recipe for a PDF.
 */
export async function extractRecipeFromPdf(
  context: ExtractionRequestContext,
  pdfBase64: string,
  opts?: Pick<ExtractOptions, 'onProgress' | 'waitForTranslation'>,
): Promise<ExtractResult> {
  const { requestId, ids } = await extractRequestFields(context, pdfRequestKey(pdfBase64), opts);
  return invokeImport('extract-recipe', requestId, { pdf_base64: pdfBase64, ...ids }, progressOf(context, opts));
}

/**
 * Sends a recipe someone wrote out as text (ADR 032: a WhatsApp message) to `extract-recipe`. One credit, like a photo,
 * and nothing when it isn't a recipe (`not_food`, `no_recipe`). The recipe comes back with no link, marked as written.
 * There is no Guess the recipe for a text. A text outside MIN/MAX_RECIPE_TEXT_CHARS is answered here, unsent.
 */
export async function extractRecipeFromText(context: ExtractionRequestContext, text: string): Promise<ExtractResult> {
  const trimmed = text.trim();
  if (trimmed.length < MIN_RECIPE_TEXT_CHARS || trimmed.length > MAX_RECIPE_TEXT_CHARS) {
    const tooShort = trimmed.length < MIN_RECIPE_TEXT_CHARS;
    return {
      status: 'failed',
      platform: 'text',
      code: tooShort ? 'text_too_short' : 'text_too_long',
      message: tooShort
        ? "That's too short to be a recipe. Try a message with the ingredients and steps."
        : 'That text is too long. Try just the recipe, under 20,000 characters.',
      tokens_charged: 0,
    };
  }
  const { requestId, ids } = await extractRequestFields(context, textRequestKey(text));
  return invokeImport('extract-recipe', requestId, { text: trimmed, ...ids });
}

const NO_REACH: Record<string, string> = {
  'extract-recipe': 'Could not reach the extraction service. Please try again.',
  'invent-recipe': 'Could not reach the invent service. Please try again.',
};

const NO_RESPONSE: Record<string, string> = {
  'extract-recipe': 'No response from the extraction service.',
  'invent-recipe': 'No response from the invent service.',
};

type Listener = (progress: ImportProgress) => void;
type ProgressRequest = { streamFetch: StreamFetch; onProgress: Listener };

function progressOf(context: ExtractionRequestContext, opts?: ExtractOptions): ProgressRequest | undefined {
  return context.streamFetch && opts?.onProgress ? { streamFetch: context.streamFetch, onProgress: opts.onProgress } : undefined;
}

type InFlight = { answer: Promise<ExtractResult>; listeners: Set<Listener>; last: ImportProgress | null };

/** Imports on their way to the server, by function, request id and whether the food check is skipped. */
const inFlightImports = new Map<string, InFlight>();

/**
 * Calls `extract-recipe` or `invent-recipe` and turns any failure into a `failed` result that keeps the request id.
 *
 * A second call for the same import while the first is still running gets the first one's answer instead of
 * starting another. The request id is per link or photo, so two screens that both react to one share (PIN-153:
 * 2 to 4 identical requests within the same 10 ms) would otherwise each run the whole AI pipeline; the user was
 * charged once, but we paid for every run.
 */
export function invokeImport(
  fn: 'extract-recipe' | 'invent-recipe',
  requestId: string,
  body: Record<string, unknown>,
  progress?: ProgressRequest,
): Promise<ExtractResult> {
  const key = `${fn}|${requestId}|${body.force_extract === true}`;
  const running = inFlightImports.get(key);
  if (running) {
    // The second screen catches up with where the first one's import is.
    if (progress) {
      running.listeners.add(progress.onProgress);
      if (running.last) progress.onProgress(running.last);
    }
    return running.answer;
  }

  const listeners = new Set<Listener>(progress ? [progress.onProgress] : []);
  const entry: InFlight = { answer: Promise.resolve(null as never), listeners, last: null };
  const report: Listener = (now) => {
    entry.last = now;
    for (const listener of listeners) listener(now);
  };
  entry.answer = sendImport(fn, requestId, body, progress ? { ...progress, onProgress: report } : undefined).finally(() =>
    inFlightImports.delete(key),
  );
  inFlightImports.set(key, entry);
  return entry.answer;
}

/** An error answer as a `failed` result. The key is kept: a 5xx can mean the reservation is still charged. */
function failedImport(details: FunctionErrorDetails, requestId: string): ExtractResult {
  const { message, code, ...quota } = details;
  return { status: 'failed', platform: 'unknown', message, code, request_id: requestId, ...quota };
}

async function sendImport(
  fn: 'extract-recipe' | 'invent-recipe',
  requestId: string,
  body: Record<string, unknown>,
  progress?: ProgressRequest,
): Promise<ExtractResult> {
  if (progress) {
    let now: ImportProgress = { stage: null, draft: null };
    const answer = await sendImportStream(progress.streamFetch, fn, body, (raw) => {
      const next = readImportEvent(raw, now);
      if (next) progress.onProgress((now = next));
    });
    // Null: nobody is signed in on this device, so the call goes the usual way and gets the usual refusal.
    if (answer) {
      return answer.ok
        ? importAnswer(fn, answer.body as ExtractResult | null, requestId)
        : failedImport(errorBodyDetails(answer.body, NO_REACH[fn]), requestId);
    }
  }

  const { data, error } = await supabase.functions.invoke<ExtractResult>(fn, {
    body,
  });

  if (error) {
    // Keep the key after HTTP and transport failures. A 5xx can mean the
    // reservation is still charged and waiting for compensation.
    return failedImport(await importErrorDetails(error, NO_REACH[fn]), requestId);
  }

  return importAnswer(fn, data, requestId);
}

/** A 200 answer's body as the result, with the request id on it. */
function importAnswer(fn: 'extract-recipe' | 'invent-recipe', data: ExtractResult | null, requestId: string): ExtractResult {
  if (data && typeof data === 'object' && 'error' in data) {
    const errBody = data as { error?: string };
    if (typeof errBody.error === 'string') {
      return {
        status: 'failed',
        platform: 'unknown',
        message: errBody.error,
        request_id: requestId,
      };
    }
  }

  return (
    data
      ? { ...data, request_id: requestId }
      : {
          status: 'failed',
          platform: 'unknown',
          message: NO_RESPONSE[fn],
          code: NO_RESPONSE_CODE,
          request_id: requestId,
        }
  );
}
