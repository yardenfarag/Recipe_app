/**
 * One door to every LLM call: OpenRouter chat completions with a JSON schema.
 *
 * Each task `kind` has its own primary model, fallback list and reasoning
 * effort (TASK_MODELS). OpenRouter runs the fallbacks server-side via
 * `models[]` when a provider errors. An answer whose JSON doesn't parse is
 * retried here, once, on the next fallback. Video goes through OpenRouter
 * too, as a YouTube URL or a base64 clip (ADR 015). There is no direct Gemini path any more.
 */

import { AppError, FetchError } from '../core/errors.ts';
import { parseLlmJsonText } from './llmJson.ts';
import type { LlmUsageSnapshot } from './pricing.ts';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

export type LlmPart =
  | { text: string }
  /** A URL the provider fetches itself. Only YouTube URLs work on OpenRouter. */
  | { fileData: { fileUri: string } }
  /** Inline image or video (mimeType video/* becomes a video_url data URL). */
  | { imageBase64: string; mimeType?: string }
  /**
   * A downloaded clip as raw bytes, sent as a video_url data URL. Its base64 is written straight into the request
   * body (encodeRequestBody), so a clip of tens of MB is never held as a base64 string, a data URL and a JSON text
   * as well. A 35.8 MB clip held those copies and ran the Edge Function out of memory (Dec 2026).
   */
  | { videoBytes: Uint8Array; mimeType: string }
  /**
   * An inline PDF. OpenRouter hands it to the model as is when the model reads PDFs (billed as input tokens), and
   * otherwise parses it first with its OCR engine (PIN-72).
   */
  | { pdfBase64: string; filename?: string };

export type ReasoningEffort = 'none' | 'low' | 'medium' | 'high';

/** Every `kind` that calls generateLlmJson. Keep in sync with TASK_MODELS. */
export type LlmTaskKind =
  | 'text'
  | 'video'
  | 'photo'
  | 'repair'
  | 'invent_text'
  | 'invent_photo'
  | 'invent_video'
  | 'translate'
  | 'translate_background'
  | 'transform'
  | 'remix_plan'
  | 'remix_take'
  | 'substitution'
  | 'fridge_match'
  | 'content_gate'
  | 'kitchen_photo'
  | 'remix_related'
  | 'appliances'
  | 'diets'
  | 'courses'
  | 'hub_moderation'
  | 'recipe_estimates'
  | 'amount_guesses'
  | 'ingredient_parts'
  | 'recipe_check'
  | 'pantry_scan'
  | 'ask_read'
  | 'ask_write'
  | 'recipe_chat_answer'
  | 'recipe_chat_check'
  | 'recipe_chat_suggest'
  | 'recovery_agent';

export interface TaskModelConfig {
  model: string;
  /** Tried by OpenRouter, in order, when `model` fails. Every slug must be live. */
  fallbacks: string[];
  /** Sonnet 5.5 and GPT-6.1 Sol reject `none` ("Reasoning is mandatory"). */
  reasoning: ReasoningEffort;
  /**
   * Model for a video sent as a URL (YouTube) instead of inline bytes. Only Gemini on AI Studio can
   * open the link, so a task whose `model` can't must name one here. Such a call has no fallbacks.
   */
  urlVideoModel?: string;
}

const LUNA = 'openai/gpt-6-luna';
const SOL = 'openai/gpt-6.1-sol';
const SOL_62 = 'openai/gpt-6.2-sol';
const SONNET = 'anthropic/claude-sonnet-5.5';
const HAIKU = 'anthropic/claude-haiku-5.5';
const QWEN_OMNI = 'qwen/qwen3.8-omni-flash';
const MISTRAL_SMALL = 'mistralai/mistral-small-2603';
const INKLING_MINI = 'thinkingmachines/inkling-2-mini';
const GEMINI_FLASH = 'google/gemini-3.5-flash';
const MUSE_EMBER = 'meta/muse-ember';
const TERRA = 'openai/gpt-6.1-terra';
const QWEN_MAX = 'qwen/qwen4-max';

/**
 * Picks from the PIN-44 eval (docs/research/05-llm-per-task.md, "Final model per task"), updated
 * by the 23 Nov 2026 bake-off (eval/results/bakeoff-2026-11-23.md). Remix, substitution, fridge
 * match and repair were not in either eval; they follow the closest tested task.
 *
 * The Luna family falls back to Haiku 5.5 (bake-off: 5 s typical, 95% ingredient recall, no failed
 * calls) instead of Qwen 3.8 Flash (16 s typical, 34 s slow). Haiku brings the anthropic/* Azure
 * ignore rule into these requests, which also keeps Luna off Azure; Luna still has OpenAI and
 * Bedrock endpoints.
 */
export const TASK_MODELS: Record<LlmTaskKind, TaskModelConfig> = {
  text: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  transform: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // Remix 2.0 (PIN-204). The plan proposes the takes' angles: a short answer, so it stays on Luna.
  remix_plan: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // Every remix recipe: each take, its one repair, and the one-take remix of older apps and kitchen auto-apply.
  // Remix eval of 2 Dec 2026 (eval/results/remix.md, 21 hard cases, Gemini 3.1 Pro and Opus 5.5 judges): 6.2 Sol broke
  // no rule and scored best on goal (4.93), swaps (4.71) and steps (5.00), at $0.012 a take, about $0.04 a 3-take
  // remix. Luna broke a diet or allergy rule in 29% and drifted into Spanish on English recipes. Sonnet 5.5 (from
  // another vendor, also no broken rule) is the fallback; it rejects `none`, so the task runs at `low`.
  remix_take: { model: SOL_62, fallbacks: [SONNET], reasoning: 'low' },
  substitution: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  fridge_match: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  remix_related: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // Classification over the final recipe text (ADR 017). Not in the PIN-44 eval; follows text.
  appliances: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // Which diets a Hub card fits as written (PIN-83). Classification like appliances; follows it.
  diets: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // When to serve a recipe to guests: starter, main, side, dessert (PIN-224). Classification like diets.
  courses: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // May this card be a public Hub page (PIN-153)? Classification over the recipe text, like diets.
  hub_moderation: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // Calories (with protein, carbs and fat, PIN-80), time, effort, cost, tags and metric/spoons after
  // a hand edit (PIN-79), and the PIN-80 macros backfill. Not in the PIN-44 eval; these fields came
  // from the text extract on Luna, so it follows text.
  recipe_estimates: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // An amount for each ingredient the source gave none for (ADR 047). eval/amounts.ts, 24 Dec 2026, 24 Hub recipes with
  // every amount hidden: Luna's main ingredients were within 2x of the source's in 91%, Terra's in 89%, at $0.0002 and
  // $0.0024 a recipe.
  amount_guesses: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // Part headings for a recipe that lists an ingredient twice without any. Tried on all 214 such Hub cards of
  // 14 Dec 2026: Terra gave 208 of them sensible headings with every row placed, at $0.002 and 3.7 s a recipe. Luna
  // put a row in two parts or left one out.
  ingredient_parts: { model: TERRA, fallbacks: [SONNET], reasoning: 'low' },
  // Does the recipe make sense (PIN-231)? A wrong note costs more than a missed one, so precision decided it
  // (eval/results/checks.md, 14 Dec 2026): Terra found 60 of 60 known mistakes with 0 wrong notes
  // on 44 odd but right dishes, and 1 wrong note in the whole Hub (1,064 recipes), at about $0.001 and 1.5 s.
  // Luna was wrong about 4 of 150 ordinary recipes. Sonnet misses more and is as careful.
  recipe_check: { model: TERRA, fallbacks: [SONNET], reasoning: 'low' },
  photo: { model: SONNET, fallbacks: [SOL], reasoning: 'low' },
  repair: { model: SONNET, fallbacks: [SOL], reasoning: 'low' },
  // Reasoning sweep of 7 Dec 2026 (eval/results/reasoning-2026-12-07.md): Sonnet at high won 27 of 28 blind
  // comparisons with low on 14 food photos (both judges), quality 4.57 vs 4.14, for 15% more ($0.029) and a p95 of
  // 34 s. A fallback runs at the same reasoning, and GPT-6.1 Sol at high ran past the 45 s limit on every photo
  // (GPT-6.2 Sol on 4 of 19), so the fallback is Haiku 5.5, which finished all 19 within 31 s.
  invent_photo: { model: SONNET, fallbacks: [HAIKU], reasoning: 'high' },
  // Bake-off: GPT-6.2 Sol ranked best with both judges (first 43% of the time vs 20% for 6.1 Sol),
  // about 30% faster, same price.
  // PIN-205 (12 Dec 2026, 56 real Hub translations, the shorter answer): Terra was 10% faster (7.5 s vs 8.4 s)
  // and cost $0.0047 vs $0.0104, but Sol won the blind comparison with both judges (24 to 10 and 40 to 6, the rest
  // ties), most clearly in Hebrew, Arabic and Spanish. Only about 35 of these run in nine days, so a cook waiting keeps Sol.
  translate: { model: SOL_62, fallbacks: [LUNA], reasoning: 'low' },
  // PIN-77: every app language made in the background after an extraction, and the translation backfill. Eval of
  // 26 Nov 2026 (25 cases, Sol and Terra twice, Gemini 3.1 Pro judge): Terra as good as 6.2 Sol (MQM 1.80 vs 1.86,
  // 90% vs 94% with no major error) at $0.0025 vs $0.0058 a language. Luna's Hebrew was clearly worse. Qwen 4 Max
  // falls back from another vendor (no call errors, second-best of the cheaper models).
  translate_background: { model: TERRA, fallbacks: [QWEN_MAX], reasoning: 'low' },
  // Bake-off: 6.1 Sol still ranked first for text prompts, ahead of 6.2 Sol.
  invent_text: { model: SOL, fallbacks: [LUNA], reasoning: 'low' },
  // Inkling 2 Mini led the bake-off (30/30 vs Mistral's 29/30) and ran from 23 Nov to 8 Dec 2026, but in
  // production it rejected 3.2% of extract posts against Mistral's 0.2%, and it turned away plain food captions
  // ("Viral Cheesecake Yogurt Hack", a peanut-butter burger) 2 and 3 times in 5. Mistral passed both 10 times
  // in 10. A wrong "not food" stops an import outright, so Mistral is the primary again; Inkling only on errors.
  content_gate: { model: MISTRAL_SMALL, fallbacks: [INKLING_MINI], reasoning: 'none' },
  // Is a snapped photo the inside of a fridge or cupboard? eval/kitchenPhoto.ts, 23 Dec 2026: Inkling named nearly
  // every one and never mistook a dish for one. Mistral missed about half and called a loaf of bread a cupboard, which
  // would turn a real Snap away, so it is no fallback: with no answer the food check decides alone.
  kitchen_photo: { model: INKLING_MINI, fallbacks: [], reasoning: 'none' },
  // Bake-off: on uploaded clips (Instagram, TikTok, Facebook) Muse Ember matched Gemini 3.5 Flash's
  // ingredient recall (69%; 78% on Hebrew) at about 1/18 the cost. Gemini is the first fallback, and
  // the only model for YouTube, which goes as a URL (urlVideoModel).
  video: { model: MUSE_EMBER, fallbacks: [GEMINI_FLASH, QWEN_OMNI], reasoning: 'low', urlVideoModel: GEMINI_FLASH },
  // Not in the bake-off, and inventing needs the stronger model; stays on Gemini.
  invent_video: { model: GEMINI_FLASH, fallbacks: [QWEN_OMNI], reasoning: 'low' },
  // PIN-181 pantry bake-off (eval/results/pantry.md, 26 Nov 2026, 12 models on 30 photos): GPT-6.2 Sol
  // made up 1 item (unsure, so unticked), found 94% of the food and 96% of what only the label names,
  // and every item in the Israeli kitchen, at $0.013 a photo. Sonnet 5.5 is as good on recall and the
  // fastest of the strong models, from another vendor.
  pantry_scan: { model: SOL_62, fallbacks: [SONNET], reasoning: 'low' },
  // Ask Pinch's first, free call: refuse, ask, import or brief (ADR 045). PIN-212 reading check (14 Dec 2026, 50 asks,
  // eval/results/ask-read-2026-12-14.md): Luna 42 and Haiku 43 of 48 verdicts right at under $0.0002 an ask; no
  // larger model did better.
  ask_read: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // Ask Pinch's recipe, written from the best-rated web versions. Starts as invent_text, which wrote the demo's
  // recipes; no writer bake-off yet (docs/plan/ask-pinch-v1-assumptions.md §2).
  ask_write: { model: SOL, fallbacks: [LUNA], reasoning: 'low' },
  // Pinchat (PIN-245, ADR 046). The answer is streamed (llmStream.ts). Terra is the only model that passed all 110
  // cases (eval/results/recipe-chat.md); Luna missed two critical ones and is the closest that runs without
  // reasoning. Haiku failed five critical cases, so it is not here.
  recipe_chat_answer: { model: TERRA, fallbacks: [LUNA], reasoning: 'none' },
  // Sorts the question and the photo beside the answer: the food check's model, which reads photos fast.
  recipe_chat_check: { model: MISTRAL_SMALL, fallbacks: [INKLING_MINI], reasoning: 'none' },
  // A few suggested questions per recipe, written once and kept.
  recipe_chat_suggest: { model: LUNA, fallbacks: [HAIKU], reasoning: 'none' },
  // The recovery agent's next step (PIN-251, ADR 055): search, read, propose or stop. A few calls a week, and a wrong
  // recipe costs more than the call, so it runs on a strong model. No eval yet.
  recovery_agent: { model: SONNET, fallbacks: [SOL], reasoning: 'low' },
};

/** Models that must not reach a given OpenRouter provider. */
const PROVIDER_IGNORE: Array<{ test: (model: string) => boolean; ignore: string[] }> = [
  // Azure's content filter cuts Sonnet 5.5 off mid-JSON (finish_reason content_filter, 12 Oct 2026).
  { test: (m) => m.startsWith('anthropic/'), ignore: ['azure'] },
];

export interface GenerateLlmJsonOptions {
  /** Picks the row in TASK_MODELS. Unknown kinds fall back via `tier`. */
  kind: string;
  /** @deprecated Only used when `kind` is not in TASK_MODELS: fast → text, standard → photo. */
  tier?: 'fast' | 'standard';
  /** Pin a model for this one call (tests / special cases). Fallbacks still apply. */
  model?: string;
  /** The answer may repeat private text (Pinchat's question or photo): an answer that doesn't parse is logged by length only. */
  privateOutput?: boolean;
  systemPrompt: string;
  parts: LlmPart[];
  responseSchema: Record<string, unknown>;
  timeoutMs: number;
  /**
   * The most the first model gets, out of `timeoutMs`. When it times out, the call is retried on
   * the next fallback with the time left. OpenRouter's own fallbacks only cover provider errors,
   * never a model that is up but slow, so without this a stalled model uses up the whole call.
   */
  attemptTimeoutMs?: number;
  /**
   * Lets the caller give the call up (a video read started alongside the text call, when the text turns out to be
   * enough). An abandoned call fails like any other, and is never retried on a fallback.
   */
  signal?: AbortSignal;
  maxOutputTokens: number;
  /** Error context prefix, e.g. "translateRecipe.ts: translateRecipeWithLlm". */
  context: string;
}

export interface GenerateLlmJsonResult<T> {
  data: T;
  usage: LlmUsageSnapshot;
  model: string;
  /** The whole call, until the answer was read. It stopped at the response headers until Dec 2026. */
  durationMs: number;
  /** USD cost reported by OpenRouter (`usage.cost`). */
  costUsd?: number;
}

/**
 * Eval-only (eval/run.ts): pin each call to one model with no fallbacks, so a
 * result belongs to exactly that model. Never set in Edge Functions.
 */
export type LlmEvalHook = {
  model: () => string | null;
  /** Overrides the task's reasoning effort. */
  reasoning?: () => string | null;
  /** Extra OpenRouter provider slugs to skip (`provider.ignore`). */
  ignoreProviders?: () => string[] | null;
  onResult?: (result: GenerateLlmJsonResult<unknown>) => void;
};

let evalHook: LlmEvalHook | null = null;

export function setEvalHook(hook: LlmEvalHook | null): void {
  evalHook = hook;
}

function evalModel(): string | null {
  return evalHook?.model() ?? null;
}

/** What an eval run pins for the current call, for the streaming client (llmStream.ts). Null outside an eval. */
export function evalOverrides(): { model: string | null; reasoning: string | null } {
  return { model: evalModel(), reasoning: evalHook?.reasoning?.() ?? null };
}

export function resolveOpenRouterApiKey(): string | undefined {
  const key =
    Deno.env.get('OPENROUTER_API_KEY')?.trim() ||
    Deno.env.get('OPEN_ROUTER_API_KEY')?.trim();
  return key || undefined;
}

function isTaskKind(kind: string): kind is LlmTaskKind {
  return Object.prototype.hasOwnProperty.call(TASK_MODELS, kind);
}

function envKeyFor(kind: string): string {
  return kind.toUpperCase().replace(/[^A-Z0-9]/g, '_');
}

function splitModels(raw: string | undefined): string[] | null {
  const list = (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return list.length > 0 ? list : null;
}

/**
 * Model config for a task, after env overrides:
 * `OPENROUTER_MODEL_<KIND>` (primary), `OPENROUTER_FALLBACKS_<KIND>` (comma
 * list, `none` to disable) and `OPENROUTER_REASONING_<KIND>`.
 */
export function resolveTaskModel(kind: string, tier?: 'fast' | 'standard'): TaskModelConfig {
  let base: TaskModelConfig;
  if (isTaskKind(kind)) {
    base = TASK_MODELS[kind];
  } else {
    console.warn('[llm] unknown kind, using tier default', { kind, tier: tier ?? 'standard' });
    base = tier === 'fast' ? TASK_MODELS.text : TASK_MODELS.photo;
  }
  const suffix = envKeyFor(kind);
  const model = Deno.env.get(`OPENROUTER_MODEL_${suffix}`)?.trim() || base.model;
  const rawFallbacks = Deno.env.get(`OPENROUTER_FALLBACKS_${suffix}`)?.trim();
  const fallbacks =
    rawFallbacks?.toLowerCase() === 'none'
      ? []
      : (splitModels(rawFallbacks) ?? base.fallbacks).filter((m) => m !== model);
  const rawReasoning = Deno.env.get(`OPENROUTER_REASONING_${suffix}`)?.trim().toLowerCase();
  const reasoning: ReasoningEffort =
    rawReasoning === 'none' || rawReasoning === 'low' || rawReasoning === 'medium' || rawReasoning === 'high'
      ? rawReasoning
      : base.reasoning;
  return { model, fallbacks, reasoning, ...(base.urlVideoModel ? { urlVideoModel: base.urlVideoModel } : {}) };
}

/** Every slug the defaults can send to OpenRouter. The live-slug test checks these. */
export function defaultModelSlugs(): string[] {
  const slugs = new Set<string>();
  for (const config of Object.values(TASK_MODELS)) {
    slugs.add(config.model);
    config.fallbacks.forEach((m) => slugs.add(m));
    if (config.urlVideoModel) slugs.add(config.urlVideoModel);
  }
  return [...slugs].sort();
}

export function providerIgnoreFor(models: string[]): string[] {
  const ignore = new Set<string>();
  for (const model of models) {
    for (const rule of PROVIDER_IGNORE) {
      if (rule.test(model)) rule.ignore.forEach((p) => ignore.add(p));
    }
  }
  evalHook?.ignoreProviders?.()?.forEach((p) => ignore.add(p));
  return [...ignore];
}

function schemaName(kind: string): string {
  const cleaned = kind.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || 'result';
}

/** Random per process, so no caption or prompt text can contain a placeholder. */
const PLACEHOLDER_NONCE = crypto.randomUUID().replaceAll('-', '');

/** Stands in for a raw clip's data URL in the JSON until encodeRequestBody writes the clip in its place. */
function inlineVideoPlaceholder(index: number): string {
  return `__pinch_inline_video_${PLACEHOLDER_NONCE}_${index}__`;
}

/** The raw clips in `parts`, in the order their placeholders appear. */
export function inlineVideos(parts: LlmPart[]): Array<{ videoBytes: Uint8Array; mimeType: string }> {
  return parts.filter((part): part is { videoBytes: Uint8Array; mimeType: string } => 'videoBytes' in part);
}

export function partsToOpenRouterContent(
  parts: LlmPart[],
): string | Array<Record<string, unknown>> {
  const content: Array<Record<string, unknown>> = [];
  let videoIndex = 0;
  for (const part of parts) {
    if ('videoBytes' in part) {
      content.push({ type: 'video_url', video_url: { url: inlineVideoPlaceholder(videoIndex++) } });
    } else if ('text' in part) {
      content.push({ type: 'text', text: part.text });
    } else if ('imageBase64' in part) {
      const mime = part.mimeType?.trim() || 'image/jpeg';
      const url = `data:${mime};base64,${part.imageBase64}`;
      content.push(
        mime.startsWith('video/')
          ? { type: 'video_url', video_url: { url } }
          : { type: 'image_url', image_url: { url } },
      );
    } else if ('fileData' in part) {
      content.push({ type: 'video_url', video_url: { url: part.fileData.fileUri } });
    } else if ('pdfBase64' in part) {
      content.push({
        type: 'file',
        file: {
          filename: part.filename?.trim() || 'recipe.pdf',
          file_data: `data:application/pdf;base64,${part.pdfBase64}`,
        },
      });
    }
  }
  if (content.length === 1 && content[0].type === 'text') {
    return String(content[0].text);
  }
  return content;
}

const BASE64_ALPHABET = new TextEncoder().encode(
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',
);

/** Writes `bytes` as base64 into `out` at `offset` and returns the offset after it. */
function writeBase64(bytes: Uint8Array, out: Uint8Array, offset: number): number {
  const table = BASE64_ALPHABET;
  let o = offset;
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out[o++] = table[(n >> 18) & 63];
    out[o++] = table[(n >> 12) & 63];
    out[o++] = table[(n >> 6) & 63];
    out[o++] = table[n & 63];
  }
  const left = bytes.length - i;
  if (left > 0) {
    const n = (bytes[i] << 16) | (left === 2 ? bytes[i + 1] << 8 : 0);
    out[o++] = table[(n >> 18) & 63];
    out[o++] = table[(n >> 12) & 63];
    out[o++] = left === 2 ? table[(n >> 6) & 63] : 61; // '='
    out[o++] = 61;
  }
  return o;
}

/**
 * The request body: the JSON text, or, when `videos` holds raw clips, one byte buffer with each clip's data URL
 * written in place of its placeholder. The clip is then held twice at most (its bytes and the body), not five times.
 */
export function encodeRequestBody(
  body: Record<string, unknown>,
  videos: Array<{ videoBytes: Uint8Array; mimeType: string }>,
): string | Uint8Array<ArrayBuffer> {
  const json = JSON.stringify(body);
  if (videos.length === 0) return json;
  const encoder = new TextEncoder();
  const pieces: Array<{ text: Uint8Array } | { prefix: Uint8Array; bytes: Uint8Array }> = [];
  let rest = json;
  videos.forEach((video, index) => {
    const placeholder = inlineVideoPlaceholder(index);
    const at = rest.indexOf(placeholder);
    if (at < 0) throw new Error(`encodeRequestBody: no placeholder for clip ${index}`);
    pieces.push({ text: encoder.encode(rest.slice(0, at)) });
    pieces.push({ prefix: encoder.encode(`data:${video.mimeType};base64,`), bytes: video.videoBytes });
    rest = rest.slice(at + placeholder.length);
  });
  pieces.push({ text: encoder.encode(rest) });

  const size = pieces.reduce(
    (sum, piece) =>
      sum + ('text' in piece ? piece.text.length : piece.prefix.length + 4 * Math.ceil(piece.bytes.length / 3)),
    0,
  );
  const out = new Uint8Array(size);
  let offset = 0;
  for (const piece of pieces) {
    if ('text' in piece) {
      out.set(piece.text, offset);
      offset += piece.text.length;
    } else {
      out.set(piece.prefix, offset);
      offset = writeBase64(piece.bytes, out, offset + piece.prefix.length);
    }
  }
  return out;
}

/**
 * Qwen wraps the object in a one-element array on most video answers. When
 * the schema asks for an object, take the first object inside the array.
 */
export function unwrapTopLevelArray<T>(data: unknown, schema: Record<string, unknown>): T {
  if (Array.isArray(data) && schema.type === 'object') {
    const first = data.find((item) => item && typeof item === 'object' && !Array.isArray(item));
    if (first) return first as T;
  }
  return data as T;
}

function contentToText(rawContent: unknown): string {
  if (typeof rawContent === 'string') return parseLlmJsonText(rawContent);
  if (Array.isArray(rawContent)) {
    return parseLlmJsonText(
      rawContent
        .map((part) =>
          part && typeof part === 'object' && 'text' in part
            ? String((part as { text?: string }).text ?? '')
            : '',
        )
        .join(''),
    );
  }
  return '';
}

/** Below this much of the caller's timeout left, a retry can't finish, so the first failure stands. */
const MIN_RETRY_MS = 5_000;

/** The model answered (HTTP 200), but its JSON didn't parse. */
class InvalidLlmJsonError extends AppError {
  constructor(
    context: string,
    readonly usedModel: string,
  ) {
    super(context, 'OpenRouter returned invalid JSON', { model: usedModel });
    this.name = 'InvalidLlmJsonError';
  }
}

/** The model answered (HTTP 200) with no content: a refusal, a content filter, or out of tokens. */
class EmptyLlmContentError extends AppError {
  constructor(
    context: string,
    readonly usedModel: string,
    finishReason: string,
  ) {
    super(context, 'OpenRouter returned no content', { model: usedModel, finishReason });
    this.name = 'EmptyLlmContentError';
  }
}

/** Characters of the answer logged on each side of where JSON.parse stopped. */
const JSON_ERROR_WINDOW = 80;

/** What to log about an answer that didn't parse: its end, and the text around the break. */
export function describeInvalidJson(text: string, err: unknown): Record<string, unknown> {
  const message = err instanceof Error ? err.message : String(err);
  const position = Number(message.match(/position (\d+)/)?.[1]);
  return {
    length: text.length,
    parseError: message.slice(0, 200),
    head: text.slice(0, 120),
    tail: text.slice(-200),
    ...(Number.isFinite(position)
      ? {
          position,
          around: text.slice(Math.max(0, position - JSON_ERROR_WINDOW), position + JSON_ERROR_WINDOW),
        }
      : {}),
  };
}

/** A request that ran out of time, before or while its body was read. */
function isTimeout(err: unknown): boolean {
  return err instanceof FetchError && err.details?.timedOut === true;
}

/** The models after `usedModel` in the chain. A slug OpenRouter reports with a suffix still matches. */
function modelsAfter(chain: string[], usedModel: string): string[] {
  const at = chain.findIndex((m) => usedModel === m || usedModel.startsWith(`${m}-`));
  return chain.slice(at === -1 ? 1 : at + 1);
}

export async function generateOpenRouterJson<T>(
  options: GenerateLlmJsonOptions,
  apiKey: string,
): Promise<GenerateLlmJsonResult<T>> {
  const task = resolveTaskModel(options.kind, options.tier);
  const pinned = evalModel();
  // Only Gemini on AI Studio fetches a YouTube URL. A fallback would get a link it can't
  // open and could answer from the text alone, so a URL video fails cleanly instead.
  const hasUrlVideo = options.parts.some((p) => 'fileData' in p);
  const model = pinned ?? options.model ?? (hasUrlVideo && task.urlVideoModel ? task.urlVideoModel : task.model);
  const fallbacks = pinned || hasUrlVideo ? [] : task.fallbacks.filter((m) => m !== model);
  const reasoning = evalHook?.reasoning?.() ?? task.reasoning;
  const started = Date.now();
  const firstTimeoutMs = options.attemptTimeoutMs && fallbacks.length > 0
    ? Math.min(options.attemptTimeoutMs, options.timeoutMs)
    : options.timeoutMs;

  try {
    return await requestOpenRouterJson<T>(options, apiKey, {
      model,
      fallbacks,
      reasoning,
      timeoutMs: firstTimeoutMs,
    });
  } catch (err) {
    if (options.signal?.aborted) throw err;
    if (firstTimeoutMs < options.timeoutMs && isTimeout(err)) {
      const remainingMs = options.timeoutMs - (Date.now() - started);
      if (remainingMs < MIN_RETRY_MS) throw err;
      console.warn('[openrouter] timed out, retrying on fallback', {
        failedModel: model,
        model: fallbacks[0],
        kind: options.kind,
        attemptTimeoutMs: firstTimeoutMs,
        remainingMs,
      });
      return await requestOpenRouterJson<T>(options, apiKey, {
        model: fallbacks[0],
        fallbacks: fallbacks.slice(1),
        reasoning,
        timeoutMs: remainingMs,
      });
    }
    if (!(err instanceof InvalidLlmJsonError || err instanceof EmptyLlmContentError)) throw err;
    // OpenRouter's models[] only covers provider errors. A 200 with broken JSON (extract-recipe,
    // 21 Nov 2026) or with no content at all never reaches the fallback, so retry on it here.
    // inkling-2-mini on Relace began stopping at max_tokens with no content on some image +
    // title inputs (content_gate, 26 Nov 2026), which failed those imports with gate_unavailable.
    const problem = err instanceof EmptyLlmContentError ? 'no content' : 'invalid JSON';
    const next = modelsAfter([model, ...fallbacks], err.usedModel);
    const remainingMs = options.timeoutMs - (Date.now() - started);
    if (next.length === 0 || remainingMs < MIN_RETRY_MS) {
      console.error(`[openrouter] ${problem}, not retrying`, {
        model: err.usedModel,
        kind: options.kind,
        reason: next.length === 0 ? 'no_fallback' : 'no_time',
        remainingMs,
      });
      throw err;
    }
    console.warn(`[openrouter] ${problem}, retrying on fallback`, {
      failedModel: err.usedModel,
      model: next[0],
      kind: options.kind,
      remainingMs,
    });
    return await requestOpenRouterJson<T>(options, apiKey, {
      model: next[0],
      fallbacks: next.slice(1),
      reasoning,
      timeoutMs: remainingMs,
    });
  }
}

/**
 * One chat completion. Throws InvalidLlmJsonError when the answer doesn't parse and
 * EmptyLlmContentError when there is no answer; the caller retries both on the next model.
 */
async function requestOpenRouterJson<T>(
  options: GenerateLlmJsonOptions,
  apiKey: string,
  attempt: { model: string; fallbacks: string[]; reasoning: ReasoningEffort | string; timeoutMs: number },
): Promise<GenerateLlmJsonResult<T>> {
  const { model, fallbacks, reasoning, timeoutMs } = attempt;
  const ignore = providerIgnoreFor([model, ...fallbacks]);
  const userContent = partsToOpenRouterContent(options.parts);

  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: options.systemPrompt },
      { role: 'user', content: userContent },
    ],
    max_tokens: options.maxOutputTokens,
    reasoning: { effort: reasoning },
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: schemaName(options.kind),
        strict: false,
        schema: options.responseSchema,
      },
    },
    provider: {
      allow_fallbacks: true,
      data_collection: 'deny',
      // Skip hosts that would silently ignore response_format.
      require_parameters: true,
      ...(ignore.length > 0 ? { ignore } : {}),
    },
  };
  if (fallbacks.length > 0) {
    body.models = fallbacks;
  }

  const hasImage = options.parts.some(
    (p) => 'imageBase64' in p && !(p.mimeType ?? '').startsWith('video/'),
  );
  const hasVideo = options.parts.some(
    (p) =>
      'fileData' in p || 'videoBytes' in p || ('imageBase64' in p && (p.mimeType ?? '').startsWith('video/')),
  );
  const hasPdf = options.parts.some((p) => 'pdfBase64' in p);
  console.log('[openrouter] start', {
    model,
    fallbacks,
    reasoning,
    ignore,
    kind: options.kind,
    timeoutMs,
    maxOutputTokens: options.maxOutputTokens,
    hasImage,
    hasVideo,
    hasPdf,
  });

  const controller = new AbortController();
  // Covers the whole call, body included: OpenRouter can send the headers and then stall on the body, and a
  // timer cleared once the headers arrived left `res.json()` waiting with no limit (PIN-204).
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abandon = () => controller.abort();
  if (options.signal?.aborted) abandon();
  else options.signal?.addEventListener('abort', abandon, { once: true });
  const started = Date.now();
  try {
    return await requestOpenRouterJsonWithin<T>(options, apiKey, attempt, body, controller.signal, started);
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abandon);
  }
}

/** Rejects with an AbortError when `signal` aborts first, and cancels the body it was reading. */
function readBodyWithin<T>(res: Response, read: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    res.body?.cancel().catch(() => {});
    return Promise.reject(new DOMException('The body read timed out', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      res.body?.cancel().catch(() => {});
      reject(new DOMException('The body read timed out', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    read.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

async function requestOpenRouterJsonWithin<T>(
  options: GenerateLlmJsonOptions,
  apiKey: string,
  attempt: { model: string; fallbacks: string[]; reasoning: ReasoningEffort | string; timeoutMs: number },
  body: Record<string, unknown>,
  signal: AbortSignal,
  started: number,
): Promise<GenerateLlmJsonResult<T>> {
  const { model, timeoutMs } = attempt;
  let res: Response;
  try {
    res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://pinch-app.io',
        'X-Title': 'Pinch',
      },
      body: encodeRequestBody(body, inlineVideos(options.parts)),
      signal,
    });
  } catch (err) {
    throw requestFailed(options, err, { model, timeoutMs, started });
  }

  // The headers only: OpenRouter sends them while the model is still writing.
  console.log('[openrouter] response', {
    model,
    kind: options.kind,
    ms: Date.now() - started,
    status: res.status,
  });

  if (!res.ok) {
    let errText = '';
    try {
      errText = await readBodyWithin(res, res.text(), signal);
    } catch (err) {
      throw requestFailed(options, err, { model, timeoutMs, started });
    }
    throw new FetchError(options.context, 'OpenRouter API returned an error', {
      status: res.status,
      body: errText.slice(0, 800),
      model,
    });
  }

  let rawPayload: unknown;
  try {
    rawPayload = await readBodyWithin(res, res.json(), signal);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw requestFailed(options, err, { model, timeoutMs, started });
    throw err;
  }
  const payload = rawPayload as {
    model?: string;
    provider?: string;
    choices?: { message?: { content?: unknown }; finish_reason?: string; native_finish_reason?: string }[];
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
      cost?: number;
      completion_tokens_details?: { reasoning_tokens?: number };
    };
  };

  const usedModel = typeof payload.model === 'string' && payload.model.trim()
    ? payload.model.trim()
    : model;
  const choice = payload.choices?.[0];
  const jsonText = contentToText(choice?.message?.content);

  if (!jsonText) {
    // A refusal or content filter shows up here, not as an HTTP error.
    console.error('[openrouter] empty content', {
      model: usedModel,
      provider: payload.provider,
      kind: options.kind,
      finishReason: choice?.finish_reason,
      nativeFinishReason: choice?.native_finish_reason,
    });
    throw new EmptyLlmContentError(options.context, usedModel, choice?.finish_reason ?? 'unknown');
  }

  let data: T;
  try {
    data = unwrapTopLevelArray<T>(JSON.parse(jsonText), options.responseSchema);
  } catch (err) {
    console.error('[openrouter] invalid JSON', {
      model: usedModel,
      provider: payload.provider,
      kind: options.kind,
      ms: Date.now() - started,
      finishReason: choice?.finish_reason,
      nativeFinishReason: choice?.native_finish_reason,
      completionTokens: payload.usage?.completion_tokens,
      costUsd: payload.usage?.cost,
      // `privateOutput`: the answer may repeat what a cook wrote or photographed, so only its length is logged.
      ...(options.privateOutput ? { length: jsonText.length } : describeInvalidJson(jsonText, err)),
    });
    throw new InvalidLlmJsonError(options.context, usedModel);
  }

  const promptTokenCount = Number(payload.usage?.prompt_tokens ?? 0) || 0;
  const candidatesTokenCount = Number(payload.usage?.completion_tokens ?? 0) || 0;
  const thoughtsTokenCount =
    Number(payload.usage?.completion_tokens_details?.reasoning_tokens ?? 0) || 0;
  const costUsd = Number(payload.usage?.cost);
  const usage: LlmUsageSnapshot = {
    model: usedModel,
    kind: options.kind,
    promptTokenCount,
    candidatesTokenCount,
    thoughtsTokenCount,
    totalTokenCount:
      Number(payload.usage?.total_tokens ?? 0) ||
      promptTokenCount + candidatesTokenCount,
    ...(Number.isFinite(costUsd) ? { costUsd } : {}),
  };

  return {
    data,
    usage,
    model: usedModel,
    durationMs: Date.now() - started,
    ...(Number.isFinite(costUsd) ? { costUsd } : {}),
  };
}

/** A request that failed or timed out, before or while its body was read. */
function requestFailed(
  options: GenerateLlmJsonOptions,
  err: unknown,
  at: { model: string; timeoutMs: number; started: number },
): FetchError {
  // Given up by the caller is not a timeout: nothing is retried, and nobody is told the model was slow.
  const abandoned = options.signal?.aborted === true;
  const isTimeout = !abandoned && err instanceof Error && err.name === 'AbortError';
  if (abandoned) {
    console.log('[openrouter] call given up by the caller', {
      model: at.model,
      kind: options.kind,
      ms: Date.now() - at.started,
    });
  } else {
    console.error('[openrouter] fetch failed', {
      model: at.model,
      kind: options.kind,
      ms: Date.now() - at.started,
      timedOut: isTimeout,
    });
  }
  return new FetchError(options.context, 'OpenRouter request failed', {
    timedOut: isTimeout,
    ...(abandoned ? { abandoned: true } : {}),
    timeoutMs: at.timeoutMs,
    model: at.model,
    originalError: err instanceof Error ? err.message : String(err),
  });
}

/** Calls OpenRouter with the task's model and fallbacks. */
export async function generateLlmJson<T>(
  options: GenerateLlmJsonOptions,
): Promise<GenerateLlmJsonResult<T>> {
  const openRouterKey = resolveOpenRouterApiKey();
  if (!openRouterKey) {
    throw new AppError(options.context, 'OPENROUTER_API_KEY is not configured');
  }
  const result = await generateOpenRouterJson<T>(options, openRouterKey);
  evalHook?.onResult?.(result);
  return result;
}

/** Models occasionally emit U+0000 inside accented words under structured output. */
export function sanitizeLlmText(value: string): string {
  return value.replace(/\u0000/g, '');
}
