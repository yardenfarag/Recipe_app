// Recipe extraction prompts and the content ladder. Every model call goes through
// llmClient.ts (OpenRouter, per-task models) with a JSON schema.

import { FetchError } from '../core/errors.ts';
import {
  EXTRACTED_INGREDIENT_SCHEMA,
  MEASUREMENT_RULES,
  PART_RULES,
  mapDualIngredients,
  type DualIngredient,
} from '../recipes/ingredientAmounts.ts';
import { filledFieldsSummary } from './classifyRecipe.ts';
import { NUTRITION_RULES, NUTRITION_SCHEMA_PROPERTIES } from '../recipes/nutrition.ts';
import { PIECES_REQUIRED, PIECES_SCHEMA_PROPERTIES } from '../recipes/pieces.ts';
import { generateLlmJson, resolveTaskModel, type LlmPart } from '../llm/llmClient.ts';
import type { Platform } from './platform.ts';
import type { LlmUsageSnapshot } from '../llm/pricing.ts';
import { fetchSlides, slideReferer } from './slides.ts';
import { prefetchVideo, type ResolvedVideoPart, resolveVideoPart, type VideoPrefetch } from './videoInput.ts';
import { formatMaxVideoDurationLabel, isVideoTooLong } from './videoLimits.ts';
import { MAX_PAGE_CHARS } from './webRecipe.ts';

export type { LlmUsageSnapshot } from '../llm/pricing.ts';

const TEXT_TIMEOUT_MS = 35_000;
const VIDEO_TIMEOUT_MS = 120_000;
/** Below this much time left, a call isn't started: it would be cut off before it could answer. */
const MIN_TEXT_MS = 8_000;
const MIN_VIDEO_MS = 25_000;
/** The download needs time too, so the video rung isn't started with less than this left. */
const MIN_VIDEO_RUNG_MS = MIN_VIDEO_MS + 10_000;

/** Resolves to the promise's value, or null if `at` (epoch ms) comes first. No deadline: waits. */
export async function beforeDeadline<T>(promise: Promise<T>, at: number | undefined): Promise<T | null> {
  if (at === undefined) return await promise;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), Math.max(0, at - Date.now()));
  });
  try {
    return await Promise.race([promise, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** A step's timeout: its own cap, or less when the caller's deadline is closer. */
function stepTimeout(capMs: number, deadlineAt: number | undefined): number {
  if (deadlineAt === undefined) return capMs;
  return Math.max(0, Math.min(capMs, deadlineAt - Date.now()));
}
export const TEXT_MAX_OUTPUT_TOKENS = 6_144;
const VIDEO_MAX_OUTPUT_TOKENS = 6_144;
/** The longest description is a webpage's text, already cut to fit by webRecipe.ts. */
const MAX_DESCRIPTION_CHARS = MAX_PAGE_CHARS;
/** About 30 minutes of speech, so a long video whose recipe is only spoken is read to the end (PIN-151). */
const MAX_CAPTIONS_CHARS = 30_000;
const MAX_COMMENTS = 12;
const MAX_COMMENT_CHARS = 500;
/** The creator often writes the whole recipe in a comment: 500 characters stopped a focaccia before its first rest. */
const MAX_CREATOR_COMMENT_CHARS = 5_000;
/** extract-recipe refuses a longer `text` (textRecipe.ts); this only guards a direct caller. */
const MAX_MESSAGE_CHARS = 20_000;

export const CALORIE_RULES = `- calories_reasoning: one short phrase naming the main caloric ingredients and confirming calories is TOTAL for all servings.
- calories: combined kcal for ALL portions at the stated servings (not per-portion). Example: a batch of 12 cookies, 150 kcal each on the page → servings=12, calories=1800. Always a real estimate, never 0 or a placeholder: when amounts are missing or vague ("a can", "a bag"), assume typical amounts for this dish. When the source states no calories, add up the ingredients of the whole batch; never guess the kcal of one piece and multiply it.
- servings: equal portions the recipe yields (usually 1–12). When the source doesn't say, estimate how many people it feeds at typical portions: a loaf, cake, pie, tray or pot is several (a whole turkey ≈ 10, a loaf of bread ≈ 12 slices, a 9x13 pan ≈ 12, a pot of soup ≈ 6); 1 only for one person's portion. Keep a number of people or portions the source states.
- A number of pieces is not a number of servings when a person eats several of them: nuggets, meatballs, falafel, latkes, fritters, dumplings, canapés. Recipe pages often put that count where the servings go (recipeYield "24", "24 patties", "Servings: 22 meatballs"): still work out how many people the whole batch feeds. "20-25 nuggets" from 500 g chicken → 4, "24 falafel" → 6. A piece that is a portion by itself does count as one: a cookie, muffin, brownie, bread roll, pancake, deviled egg or slice of cake ("18 cookies" → 18).
${NUTRITION_RULES}`;

export const TIME_RULES = `- time_reasoning: one short phrase (prep + cook/bake + waits).
- estimated_time_minutes: TOTAL wall-clock minutes until ready — include oven and mandatory waits, not just hands-on time. Example: mix 15 + chill 30 + bake 12 + cool 5 → 62.`;

/**
 * Tags are words in the recipe's own language when the app is in that language, never translated (collections.ts on the
 * share page and mealKinds.ts read them in each of the five). Without this the estimates filler wrote English tags on
 * 19 of 21 Russian, Arabic and Spanish recipes (30 Dec 2026): the only example was English.
 *
 * A recipe in any other language (Turkish, French, Korean…) gets English tags, Yarden's decision of 30 Dec 2026: the
 * cook reads the app in one of the five, and nothing that reads tags knows the words of the others.
 */
export const TAG_LANGUAGE_RULE =
  'The language of the tags depends on the language of the recipe. A recipe in English, Hebrew, Spanish, Russian or Arabic: tags in that same language (never English tags on a Hebrew, Spanish, Russian or Arabic recipe). A recipe in ANY other language (Turkish, French, German, Italian, Korean…): tags in English, NOT in the recipe\'s language, so a Turkish "fırında sütlaç" gets ["dessert","rice pudding","baked","turkish"] and a French "gratin dauphinois" gets ["side dish","gratin","baked","french"].';
export const TAG_RULES = `- tags: 3–6 short lowercase labels that say the recipe's cuisine, meal, dish type, method or traits. ${TAG_LANGUAGE_RULE} For a recipe in English: ["dessert","cookies","baked","american"]; in Russian: ["десерт","печенье","выпечка","американская кухня"]; in Arabic: ["حلى","كوكيز","مخبوز","أمريكي"]; in Hebrew: ["קינוח","עוגיות","אפייה","אמריקאי"]. No hashtags or invented diet claims.`;
export const LANGUAGE_RULE =
  '- source_language: the lowercase ISO 639-1 language code used by the extracted title, ingredients, and instructions (for example en, es, he, ru, ar, de, or fr).';

export const INSTRUCTION_RULES = `- Write clear, followable home-cook steps without turning them into a lab protocol.
- Preserve sensory cues, asides, and distinctive wording from the source ("until it smells nutty", "don't walk away") when they are already clear.
- Preserve every explicit cooking action and keep the steps in the correct order. Split dense directions into separate steps when that makes them easier to follow.
- Make each step actionable: name what to add or do, where to do it, and include any stated time, temperature, texture, or visual cue.
- Whenever an ingredient is used, include its stated quantity and unit directly in that instruction only if the source stated it. Keep the ingredient list and instructions consistent.
- When the source says how many pieces the batch makes ("20-25 nuggets"), keep that number in the step that shapes, fills or cuts them.
- Never invent a quantity, ingredient, technique, time, temperature, equipment, or missing action. If a detail is absent, leave it unstated rather than filling it in.
- Use short, simple sentences and direct verbs. Avoid vague wording such as "mix everything" when the source identifies the ingredients.`;

/**
 * The food check turns these away first, but it sees only the cover and a short caption: on 1 Jan 2027 a coffee body scrub
 * got past it and was saved with calories and diet labels. Whoever reads the whole post can tell, before it is charged.
 */
export const NOT_EATEN_RULE = `- not_for_eating: true only for something made to be put on the body or used in the home (a body scrub, a face or hair mask, soap, a cleaning product), even with food in it. That is not a recipe: also set found_recipe to false and leave other fields empty. Anything eaten or drunk, by people or by pets, is false and is read as usual: dog and cat treats, a spice rub, a marinade. False too when there is simply no recipe.`;

const TEXT_SYSTEM_PROMPT = `You are a master chef. Analyze the provided text from a social media post or recipe webpage and extract a precise recipe.

Rules:
- Use ONLY the text provided — do not guess or invent ingredients/steps that are not present.
- Comments marked "(from the video's creator)" are especially likely to contain the complete recipe.
- When a structured recipe (schema.org JSON-LD) is present, prefer it over surrounding page chrome (ads, navigation, related posts). Its ingredient list has no headings: take the groups from the ingredient list as shown on the page.
- Include ingredients with measurements, and step-by-step instructions when present.
${MEASUREMENT_RULES}
${PART_RULES}
${INSTRUCTION_RULES}
- Estimate a cost tier from 1-3 dollar signs and an effort level when you can infer them.
${TIME_RULES}
${CALORIE_RULES}
${TAG_RULES}
${LANGUAGE_RULE}
- If the text genuinely contains no recipe, set found_recipe to false and leave other fields empty.
${NOT_EATEN_RULE}
- Do NOT invent instructions if none are present — return what you found and leave instructions empty instead.
- Return ONLY data matching the schema.`;

/**
 * Asked of a post whose video can still be watched. Captions often list the ingredients and stop after a step or two
 * ("mix the dough"), with the rest only in the video, and title + ingredients + a step used to count as a whole recipe.
 */
const STEPS_FINISH_RULES = `- Last, read your steps as a cook who has only them. missing_from_steps: name in a few words what is needed to get from the ingredients to the finished dish and is not in the steps, or leave it empty. steps_finish_the_dish: false when the steps stop early, when a main part is never made, cooked or put together (a dough that is never baked, a filling and a crust that are never joined, rice that is never cooked), or when something is baked with no temperature or time anywhere. Otherwise true: short or loose steps, "until done", missing amounts, resting, garnish and serving tips are all fine.`;

const TEXT_SYSTEM_PROMPT_WITH_VERDICT = TEXT_SYSTEM_PROMPT.replace(
  '- Return ONLY data matching the schema.',
  `${STEPS_FINISH_RULES}\n- Return ONLY data matching the schema.`,
);

// Exported for eval/ (video rung with an inline video).
export const VIDEO_SYSTEM_PROMPT = `You are a master chef. Analyze the provided social media video together with any text context and extract a precise recipe.

Rules:
- Treat the video and text context as complementary sources — prefer explicit written measurements in text over visual guesses.
- Comments marked "(from the video's creator)" are especially likely to contain the authoritative recipe.
- Include ingredients with measurements, and step-by-step instructions.
${MEASUREMENT_RULES}
${PART_RULES}
${INSTRUCTION_RULES}
- For each instruction, set timestamp_seconds to when that step begins in the video (whole seconds from 0). Omit if unclear.
- Steps must follow video chronology. Skip sponsor intros — first step may start after 0:15.
- Estimate a cost tier from 1-3 dollar signs and an effort level.
${TIME_RULES}
${CALORIE_RULES}
${TAG_RULES}
${LANGUAGE_RULE}
- If the content genuinely contains no recipe, set found_recipe to false and leave other fields empty.
${NOT_EATEN_RULE}
- Do NOT invent instructions if none are present — return what you found and leave instructions empty instead.
- Return ONLY data matching the schema.`;

// A JSON-Schema subset every structured-output model on OpenRouter accepts.
export const RECIPE_SCHEMA = {
  type: 'object',
  properties: {
    found_recipe: { type: 'boolean' },
    source_language: { type: 'string' },
    title: { type: 'string' },
    // Before servings: without it, "makes 24 falafel" was saved as 24 servings (Dec 2026).
    servings_reasoning: {
      type: 'string',
      description:
        'One short phrase: what the source says it makes (people or pieces), whether one piece is a portion or a person eats several, and so how many it serves.',
    },
    servings: { type: 'integer' },
    ...PIECES_SCHEMA_PROPERTIES,
    ingredients: {
      type: 'array',
      items: EXTRACTED_INGREDIENT_SCHEMA,
    },
    instructions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          step: { type: 'integer' },
          text: {
            type: 'string',
            description:
              'Clear, complete, plain-language cooking direction with stated ingredient quantities included where used.',
          },
          timestamp_seconds: {
            type: 'integer',
            description:
              'Video only: second in the source video when this step begins. Omit when unknown.',
          },
        },
        required: ['step', 'text'],
      },
    },
    calories_reasoning: {
      type: 'string',
      description:
        'Brief chain-of-thought: key caloric ingredients, per-portion math, confirm total vs per-serving before setting calories.',
    },
    calories: { type: 'integer' },
    // PIN-80: after calories, so the calorie estimate is made first.
    ...NUTRITION_SCHEMA_PROPERTIES,
    time_reasoning: {
      type: 'string',
      description:
        'Brief chain-of-thought: break down prep + cook/bake + required waits with minutes each, then sum to total wall-clock time before setting estimated_time_minutes.',
    },
    estimated_time_minutes: { type: 'integer' },
    cost_estimate: { type: 'string', enum: ['$', '$$', '$$$'] },
    effort_level: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
    tags: {
      type: 'array',
      items: { type: 'string' },
      description:
        "3–6 short lowercase labels: cuisine, meal, dish type, method, traits. In the recipe's language when it is English, Hebrew, Spanish, Russian or Arabic, otherwise in English.",
    },
  },
  required: [
    'found_recipe',
    'source_language',
    'title',
    'servings_reasoning',
    'servings',
    ...PIECES_REQUIRED,
    'ingredients',
    'instructions',
  ],
};

/** What a reader of someone's post, page, photo or PDF answers: RECIPE_SCHEMA, and whether it is for eating (NOT_EATEN_RULE). */
export const READ_RECIPE_SCHEMA = {
  ...RECIPE_SCHEMA,
  properties: { not_for_eating: { type: 'boolean' }, ...RECIPE_SCHEMA.properties },
  required: ['not_for_eating', ...RECIPE_SCHEMA.required],
};

/** READ_RECIPE_SCHEMA with the model's own verdict on its steps, asked right after it wrote them (STEPS_FINISH_RULES). */
const TEXT_WITH_VERDICT_SCHEMA = {
  ...READ_RECIPE_SCHEMA,
  properties: Object.fromEntries(
    Object.entries(READ_RECIPE_SCHEMA.properties).flatMap(([key, value]): [string, unknown][] =>
      key === 'instructions'
        ? [[key, value], ['missing_from_steps', { type: 'string' }], ['steps_finish_the_dish', { type: 'boolean' }]]
        : [[key, value]]
    ),
  ),
  required: [...READ_RECIPE_SCHEMA.required, 'missing_from_steps', 'steps_finish_the_dish'],
};

export type ExtractionSource =
  | 'description'
  | 'comments'
  | 'captions'
  | 'video'
  | 'web'
  | 'photo';

export interface LlmRecipe {
  found_recipe: boolean;
  /** True with no recipe found: it is something for the body or the home, like a body scrub. Not saved. */
  not_for_eating?: boolean;
  source_language: string;
  title: string;
  /** Only there to get the servings right; not saved. */
  servings_reasoning?: string;
  servings: number;
  ingredients: DualIngredient[];
  instructions: { step: number; text: string; timestamp_seconds?: number }[];
  calories_reasoning?: string;
  calories?: number;
  /** PIN-80: grams for all servings, like calories. */
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
  time_reasoning?: string;
  estimated_time_minutes?: number;
  cost_estimate?: '$' | '$$' | '$$$';
  effort_level?: 'Easy' | 'Medium' | 'Hard';
  tags?: string[];
}

/** How long the ladder's own steps took, in ms (stepTimings.ts). A step that didn't run is left out. */
export type LadderTimings = {
  text_ms?: number;
  /** The clip's download, from its start (which may be before the ladder: beginVideoDownload). */
  video_download_ms?: number;
  /** The video call, or the slides call of a photo post. */
  video_ms?: number;
};

export interface LadderResult {
  recipe: LlmRecipe;
  source: ExtractionSource;
  usages: LlmUsageSnapshot[];
  /** The ladder's own; an invented recipe (inventRecipe.ts) has none. */
  timings?: LadderTimings;
  /**
   * Set when the video was read alongside the text call (`videoAlongsideText`): `used` when the ladder went on to
   * the video's answer, `discarded` when the text was a whole recipe and the video call was given up. A given-up
   * call's cost is not in `usages` (it never answered), so counting these says what reading side by side costs.
   */
  videoAlongsideText?: 'used' | 'discarded';
  /**
   * Set when the text gave a recipe whose steps don't finish the dish, so the video was read too: `video` when its
   * recipe was used, `text` when the text's was kept (no usable video, no time, or a poorer answer).
   */
  unfinishedText?: 'video' | 'text';
  /** True when Instagram download_media was needed for the video rung. */
  usedInstagramVideoDownload?: boolean;
  /**
   * Set when the video rung didn't produce a recipe for a reason other than the video itself:
   * `too_long` (duration cap) or `out_of_time` (the caller's deadline came first).
   */
  videoSkippedReason?: 'too_long' | 'out_of_time';
}

const EMPTY_RECIPE: LlmRecipe = {
  found_recipe: false,
  source_language: 'en',
  title: '',
  servings: 0,
  ingredients: [],
  instructions: [],
};

export interface ExtractInput {
  platform: Platform;
  /** Canonical or source page URL persisted to the database. */
  sourceUrl: string;
  /** Direct video URL for multimodal fallback (IG/TikTok CDN). Falls back to sourceUrl. */
  videoUrl?: string;
  /** Source video length in seconds — skips multimodal when over the app limit. */
  durationSeconds?: number;
  /** A photo post's slides, in order: read in the video step when there is no video (slides.ts). */
  slideUrls?: string[];
  description?: string;
  captions?: string;
  topComments: { text: string; isCreator: boolean }[];
}

type TextSections = {
  description?: boolean;
  comments?: boolean;
  captions?: boolean;
};

/** True when the model found anything worth keeping (full or partial). */
export function llmFoundRecipe(r: LlmRecipe): boolean {
  const hasTitle = Boolean(r.found_recipe && r.title?.trim());
  const hasIngredients = r.ingredients?.length > 0;
  const hasInstructions = r.instructions?.length > 0;
  return hasTitle && (hasIngredients || hasInstructions);
}

/** Title + ingredients + steps — skip the video rung. */
export function isFullLlmRecipe(r: LlmRecipe): boolean {
  return Boolean(
    r.found_recipe &&
      r.title?.trim() &&
      r.ingredients?.length > 0 &&
      r.instructions?.length > 0,
  );
}

export function recipeCompleteness(r: LlmRecipe): number {
  let score = 0;
  if (r.found_recipe && r.title?.trim()) score += 1;
  if (r.ingredients?.length) score += 2;
  if (r.instructions?.length) score += 2;
  return score;
}

/** Whether there is a video or slides the video step can read. */
function hasReadableMedia(input: ExtractInput): boolean {
  if (input.platform === 'web') return false;
  if (input.videoUrl?.trim()) return !isVideoTooLong(input.durationSeconds);
  return Boolean(input.slideUrls?.length);
}

/**
 * Whether the video's recipe replaces the text's, when both were read. A text recipe with every part is only here
 * because its steps stop early: the video's must be whole too, and must not have lost the written ingredient list.
 */
export function prefersVideoRecipe(video: LlmRecipe, text: LlmRecipe): boolean {
  if (!isFullLlmRecipe(text)) return recipeCompleteness(video) >= recipeCompleteness(text);
  return isFullLlmRecipe(video) && video.ingredients.length >= text.ingredients.length * 0.7;
}

function textExtractionSource(
  input: ExtractInput,
  hasCaptions: boolean,
  hasComments: boolean,
): ExtractionSource {
  if (input.platform === 'web') return 'web';
  if (hasCaptions) return 'captions';
  if (hasComments) return 'comments';
  return 'description';
}

type TextStepResult = {
  recipe: LlmRecipe;
  usage: LlmUsageSnapshot | null;
  /** The model says its steps don't finish the dish. Only asked when there is a video to read next. */
  unfinished: boolean;
};

export type EarlyTextExtract =
  | { ok: true; ms: number; result: TextStepResult }
  | { ok: false; ms: number; timedOut: boolean; error: unknown };

/** Starts the text rung so it can overlap the content gate. Null when there is no text. */
export function beginTextExtraction(
  input: ExtractInput,
  deadlineAt?: number,
): Promise<EarlyTextExtract> | null {
  const hasDescription = Boolean(input.description?.trim());
  const hasComments = input.topComments.length > 0;
  const hasCaptions = Boolean(input.captions?.trim());
  if (!hasDescription && !hasComments && !hasCaptions) return null;

  const timeoutMs = stepTimeout(TEXT_TIMEOUT_MS, deadlineAt);
  if (timeoutMs < MIN_TEXT_MS) {
    console.log('[extract] text step skipped — out of time', { timeoutMs, early: true });
    return Promise.resolve({ ok: false as const, ms: 0, timedOut: true, error: new Error('out_of_time') });
  }
  console.log('[extract] text step start', { timeoutMs, early: true });
  const textStarted = Date.now();
  return extractRecipeFromText(
    input,
    { description: hasDescription, comments: hasComments, captions: hasCaptions },
    timeoutMs,
  ).then(
    (result) => {
      console.log('[extract] text step done', {
        ms: Date.now() - textStarted,
        early: true,
        found: llmFoundRecipe(result.recipe),
        full: isFullLlmRecipe(result.recipe),
        unfinished: result.unfinished,
      });
      return { ok: true as const, ms: Date.now() - textStarted, result };
    },
    (error) => {
      console.error('[extract] text step failed', {
        ms: Date.now() - textStarted,
        error: error instanceof Error ? error.message : String(error),
      });
      return { ok: false as const, ms: Date.now() - textStarted, timedOut: isLlmTimeout(error), error };
    },
  );
}

/**
 * Starts the clip's download so it overlaps the food check and the text call (videoInput.ts: prefetchVideo). Null
 * when there is no clip to download (a page, a YouTube link, a video over the length limit), or too little time
 * left for the video step to use it. The caller hands it to the ladder, and discards it if the ladder never runs.
 */
export function beginVideoDownload(input: ExtractInput, deadlineAt?: number): VideoPrefetch | null {
  if (input.platform === 'web') return null;
  if (stepTimeout(Number.POSITIVE_INFINITY, deadlineAt) < MIN_VIDEO_RUNG_MS) return null;
  return prefetchVideo(input, { waitUntil: deadlineAt === undefined ? undefined : deadlineAt - MIN_VIDEO_MS });
}

type VideoStepResult = Awaited<ReturnType<typeof extractRecipeWithVideo>>;
type VideoStepSettled = { ok: true; value: VideoStepResult } | { ok: false; error: unknown };

/** The video step as a promise that never rejects, so it can run while the text call is still being waited for. */
function startVideoStep(
  input: ExtractInput,
  deadlineAt: number | undefined,
  prefetch: VideoPrefetch | null,
  timings: LadderTimings,
): { settled: Promise<VideoStepSettled>; done: () => VideoStepSettled | null; giveUp: () => void } {
  const controller = new AbortController();
  let done: VideoStepSettled | null = null;
  const settled = extractRecipeWithVideo(input, deadlineAt, { prefetch, signal: controller.signal, timings })
    .then(
      (value): VideoStepSettled => ({ ok: true, value }),
      (error): VideoStepSettled => ({ ok: false, error }),
    )
    .then((result) => (done = result));
  return { settled, done: () => done, giveUp: () => controller.abort() };
}

/**
 * Content ladder (cheapest first): all text sources in one call, then video.
 * Partial text results still try video so missing steps can be filled (ADR 013), and so do text results whose steps
 * stop before the dish is finished (PIN-231).
 */
export async function extractRecipeWithLadder(
  input: ExtractInput,
  options?: {
    /** Resolves to null when the caller chose not to start the text call early. */
    pendingText?: Promise<EarlyTextExtract | null> | null;
    /** The extract gate said the text has no recipe: go straight to video. */
    skipText?: boolean;
    /** The clip, already downloading (beginVideoDownload). The ladder discards it when it is done. */
    pendingVideo?: VideoPrefetch | null;
    /**
     * The extract gate said the text holds only part of the recipe (jev.ts: readsVideoAlongsideText): the video is
     * read alongside the text call, not after it. Only with a clip that is already downloading, so a YouTube
     * video (no download, and the dearest call) is still read after the text.
     */
    videoAlongsideText?: boolean;
    /**
     * Epoch ms by which the ladder must be done. Each call's timeout shrinks to fit, and a rung
     * that can't fit isn't started, so the caller can still answer before the platform's request
     * timeout (Supabase: 150 s without a response).
     */
    deadlineAt?: number;
  },
): Promise<LadderResult> {
  const prefetch = options?.pendingVideo ?? null;
  const timings: LadderTimings = {};
  // The video step, started at most once: alongside the text call, or after it.
  const video: { step: ReturnType<typeof startVideoStep> | null } = { step: null };
  try {
    return await runLadder(input, options, prefetch, timings, video);
  } finally {
    // However the ladder ended, nothing reads the video any more: a call still running is given up, and the
    // clip's room in the worker's budget goes back (both do nothing once the video step has finished).
    video.step?.giveUp();
    prefetch?.discard();
  }
}

async function runLadder(
  input: ExtractInput,
  options: Parameters<typeof extractRecipeWithLadder>[1],
  prefetch: VideoPrefetch | null,
  timings: LadderTimings,
  video: { step: ReturnType<typeof startVideoStep> | null },
): Promise<LadderResult> {
  /** A reader said it is something for the body or the home (NOT_EATEN_RULE): kept when a later step finds nothing. */
  let notForEating = false;
  const noRecipe = (): LlmRecipe => (notForEating ? { ...EMPTY_RECIPE, not_for_eating: true } : EMPTY_RECIPE);
  const deadlineAt = options?.deadlineAt;
  const hasDescription = Boolean(input.description?.trim());
  const hasComments = input.topComments.length > 0;
  const hasCaptions = Boolean(input.captions?.trim());
  const hasAnyText = hasDescription || hasComments || hasCaptions;
  const usages: LlmUsageSnapshot[] = [];
  let usedInstagramVideoDownload = false;
  let textCandidate: { recipe: LlmRecipe; source: ExtractionSource } | null = null;
  let unfinished = false;
  const alongside = options?.videoAlongsideText === true && hasAnyText && !options.skipText && prefetch !== null &&
    stepTimeout(Number.POSITIVE_INFINITY, deadlineAt) >= MIN_VIDEO_RUNG_MS;

  console.log('[extract] ladder start', {
    platform: input.platform,
    textModel: resolveTaskModel('text').model,
    videoModel: resolveTaskModel('video').model,
    hasDescription,
    descriptionLen: input.description?.trim().length ?? 0,
    comments: input.topComments.length,
    hasCaptions,
    hasVideoUrl: Boolean(input.videoUrl?.trim()),
    videoUrlHost: input.videoUrl ? safeUrlHost(input.videoUrl) : null,
    durationSeconds: input.durationSeconds ?? null,
    videoTooLong: isVideoTooLong(input.durationSeconds),
    skipText: options?.skipText === true,
    videoPrefetched: prefetch !== null,
    videoAlongsideText: alongside,
  });

  if (alongside) {
    console.log('[extract] video step start — alongside the text call');
    video.step = startVideoStep(input, deadlineAt, prefetch, timings);
  }

  if (hasAnyText && !options?.skipText) {
    const textStarted = Date.now();
    let fromText: TextStepResult | null = null;
    const settled = options?.pendingText ? await options.pendingText : null;
    if (settled) {
      if (settled.ms > 0) timings.text_ms = settled.ms;
      if (!settled.ok) {
        if (!settled.timedOut) throw settled.error;
      } else {
        fromText = settled.result;
      }
    } else if (stepTimeout(TEXT_TIMEOUT_MS, deadlineAt) < MIN_TEXT_MS) {
      console.log('[extract] text step skipped — out of time');
    } else {
      const timeoutMs = stepTimeout(TEXT_TIMEOUT_MS, deadlineAt);
      console.log('[extract] text step start', { timeoutMs });
      try {
        fromText = await extractRecipeFromText(
          input,
          {
            description: hasDescription,
            comments: hasComments,
            captions: hasCaptions,
          },
          timeoutMs,
        );
      } catch (err) {
        console.error('[extract] text step failed', {
          ms: Date.now() - textStarted,
          error: err instanceof Error ? err.message : String(err),
        });
        if (!isLlmTimeout(err)) throw err;
      } finally {
        timings.text_ms = Date.now() - textStarted;
      }
    }
    if (fromText) {
      if (fromText.usage) usages.push(fromText.usage);
      console.log('[extract] text step done', {
        ms: Date.now() - textStarted,
        found: llmFoundRecipe(fromText.recipe),
        full: isFullLlmRecipe(fromText.recipe),
        unfinished: fromText.unfinished,
        foundRecipe: fromText.recipe.found_recipe,
        ingredients: fromText.recipe.ingredients?.length ?? 0,
        instructions: fromText.recipe.instructions?.length ?? 0,
        usage: fromText.usage,
      });
      notForEating = fromText.recipe.not_for_eating === true;
      if (llmFoundRecipe(fromText.recipe)) {
        const source = textExtractionSource(input, hasCaptions, hasComments);
        const recipe = normalizeLlmRecipe(fromText.recipe);
        unfinished = fromText.unfinished && isFullLlmRecipe(recipe);
        if (isFullLlmRecipe(recipe) && !unfinished) {
          // A second video pass only to attach step timestamps blocks the response
          // for up to 90s after the recipe is already complete.
          if (!video.step) return { recipe, source, usages, timings };
          // The video was being read alongside, and isn't needed after all. A call that had already answered
          // was paid for, so its cost is still logged.
          const answered = video.step.done();
          if (answered?.ok && answered.value.usage) usages.push(answered.value.usage);
          console.log('[extract] text step full — giving up the video read alongside it');
          return { recipe, source, usages, timings, videoAlongsideText: 'discarded' };
        }
        textCandidate = { recipe, source };
        console.log(
          `[extract] text step ${unfinished ? 'stops before the dish is finished' : 'partial'} — trying video before returning`,
        );
      }
    }
  } else if (hasAnyText) {
    console.log('[extract] skipping text step — extract gate routed to video');
  } else {
    console.log('[extract] skipping text step — no description/comments/captions');
  }

  if (input.platform === 'web') {
    console.log('[extract] web platform — skipping multimodal video step');
    return textCandidate
      ? { recipe: textCandidate.recipe, source: textCandidate.source, usages, timings }
      : { recipe: noRecipe(), source: 'web', usages, timings };
  }

  if (!input.videoUrl?.trim() && !input.slideUrls?.length && textCandidate) {
    console.log('[extract] skipping video step — no videoUrl, keeping partial text');
    return { recipe: textCandidate.recipe, source: textCandidate.source, usages, timings };
  }

  if (!video.step) console.log('[extract] video step start');
  if (isVideoTooLong(input.durationSeconds)) {
    console.log('[extract] video step skipped — duration over limit', {
      durationSeconds: input.durationSeconds,
      limitLabel: formatMaxVideoDurationLabel(),
    });
    if (textCandidate) {
      return { recipe: textCandidate.recipe, source: textCandidate.source, usages, timings };
    }
    return {
      recipe: noRecipe(),
      source: 'video',
      usages,
      timings,
      usedInstagramVideoDownload,
      videoSkippedReason: 'too_long',
    };
  }

  // A video step already running alongside the text call has its own time limits: it isn't cut off here.
  if (!video.step && stepTimeout(Number.POSITIVE_INFINITY, deadlineAt) < MIN_VIDEO_RUNG_MS) {
    console.log('[extract] video step skipped — out of time', {
      msLeft: stepTimeout(Number.POSITIVE_INFINITY, deadlineAt),
    });
    if (textCandidate) {
      return {
        recipe: textCandidate.recipe,
        source: textCandidate.source,
        usages,
        timings,
        ...(unfinished ? { unfinishedText: 'text' as const } : {}),
      };
    }
    return { recipe: noRecipe(), source: 'video', usages, timings, videoSkippedReason: 'out_of_time' };
  }

  /** The answer of a ladder that went on to the video step. */
  const afterVideo = (result: Omit<LadderResult, 'usages' | 'timings' | 'videoAlongsideText' | 'unfinishedText'>): LadderResult => ({
    ...result,
    usages,
    timings,
    ...(alongside ? { videoAlongsideText: 'used' as const } : {}),
    ...(unfinished ? { unfinishedText: result.source === 'video' ? 'video' as const : 'text' as const } : {}),
  });

  try {
    video.step ??= startVideoStep(input, deadlineAt, prefetch, timings);
    const settled = await video.step.settled;
    if (!settled.ok) throw settled.error;
    const fromVideo = settled.value;
    if (fromVideo.outOfTime && !textCandidate) {
      return afterVideo({
        recipe: noRecipe(),
        source: 'video',
        usedInstagramVideoDownload: fromVideo.usedInstagramVideoDownload === true,
        videoSkippedReason: 'out_of_time',
      });
    }
    if (fromVideo.usage) usages.push(fromVideo.usage);
    usedInstagramVideoDownload = fromVideo.usedInstagramVideoDownload === true;
    const videoRecipe = normalizeLlmRecipe(fromVideo.recipe);
    console.log('[extract] video step done', {
      found: llmFoundRecipe(videoRecipe),
      full: isFullLlmRecipe(videoRecipe),
      foundRecipe: videoRecipe.found_recipe,
      usage: fromVideo.usage,
    });
    if (
      llmFoundRecipe(videoRecipe) &&
      (!textCandidate || prefersVideoRecipe(videoRecipe, textCandidate.recipe))
    ) {
      return afterVideo({ recipe: videoRecipe, source: 'video', usedInstagramVideoDownload });
    }
    if (textCandidate) {
      return afterVideo({ recipe: textCandidate.recipe, source: textCandidate.source });
    }
    if (videoRecipe.not_for_eating) notForEating = true;
    return afterVideo({ recipe: noRecipe(), source: 'video', usedInstagramVideoDownload });
  } catch (err) {
    console.error('[extract] video step failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    if (textCandidate) {
      return afterVideo({ recipe: textCandidate.recipe, source: textCandidate.source });
    }
    if (isLlmTimeout(err)) {
      return afterVideo({
        recipe: noRecipe(),
        source: 'video',
        usedInstagramVideoDownload,
        // Cut short by the caller's deadline: the video may well hold a recipe.
        ...(deadlineAt !== undefined && Date.now() >= deadlineAt - 1_000
          ? { videoSkippedReason: 'out_of_time' as const }
          : {}),
      });
    }
    throw err;
  }
}

async function extractRecipeFromText(
  input: ExtractInput,
  sections: TextSections,
  timeoutMs: number,
): Promise<TextStepResult> {
  const parts = [{ text: buildTextContext(input, sections) }];
  if (!hasReadableMedia(input)) {
    return { ...await callExtractionModel(TEXT_SYSTEM_PROMPT, parts, timeoutMs, 'text'), unfinished: false };
  }
  const { recipe, usage } = await callExtractionModel(
    TEXT_SYSTEM_PROMPT_WITH_VERDICT,
    parts,
    timeoutMs,
    'text',
    undefined,
    TEXT_WITH_VERDICT_SCHEMA,
  );
  const { steps_finish_the_dish, missing_from_steps, ...rest } = recipe as LlmRecipe & {
    steps_finish_the_dish?: unknown;
    missing_from_steps?: unknown;
  };
  const unfinished = steps_finish_the_dish === false;
  if (unfinished) console.log('[extract] text step — steps stop early', { missing: String(missing_from_steps ?? '').slice(0, 200) });
  return { recipe: rest, usage, unfinished };
}

/**
 * A recipe someone wrote out in a message (ADR 032: a WhatsApp chat import). The same text prompt and model as a
 * post's caption, with the message as the only source.
 */
export function extractRecipeFromMessage(
  message: string,
  timeoutMs: number,
): Promise<{ recipe: LlmRecipe; usage: LlmUsageSnapshot | null }> {
  return callExtractionModel(TEXT_SYSTEM_PROMPT, [{ text: buildMessageContext(message) }], timeoutMs, 'text');
}

/** The model's input for a written message: the ladder's opening line, and the message under its own heading. */
export function buildMessageContext(message: string): string {
  return [
    'Extract the recipe from the sources below.',
    `\n--- MESSAGE FROM A GROUP CHAT ---\nSomeone wrote this recipe out for friends or family. It may be informal, with chat around it.\n${
      truncate(message, MAX_MESSAGE_CHARS)
    }`,
  ].join('\n');
}

const IMAGE_SYSTEM_PROMPT = `You are a master chef. Analyze the provided photo of a recipe (cookbook page, handwritten card, screenshot, or menu) and extract a precise recipe.

Rules:
- Use ONLY what is visible in the image — do not guess or invent ingredients/steps that are not present.
- Include ingredients with measurements, and step-by-step instructions when present.
${MEASUREMENT_RULES}
${PART_RULES}
${INSTRUCTION_RULES}
- Estimate a cost tier from 1-3 dollar signs and an effort level when you can infer them.
${TIME_RULES}
${CALORIE_RULES}
${TAG_RULES}
${LANGUAGE_RULE}
- If the image genuinely contains no recipe, set found_recipe to false and leave other fields empty.
${NOT_EATEN_RULE}
- Do NOT invent instructions if none are present — return what you found and leave instructions empty instead.
- The image may become the recipe's cover picture. Say whether it has a photo of the finished dish in it:
  - dish_photo "whole": the image is that photo (the food, nothing else worth cutting away).
  - dish_photo "part": a photo of the dish is only part of the image (a screenshot of a post, an image search, a web page, a cookbook page with a photo on it). Set dish_photo_box to the edges of that photo only, as [left, top, right, bottom], each a fraction from 0 to 1 of the image's width or height. Leave out the buttons, text, captions and frames around it.
  - dish_photo "none": no photo of the dish (a handwritten card, a page of text, a menu, a list of ingredients).
- Return ONLY data matching the schema.`;

/** The recipe schema plus where the dish's photo is in the image, for the cover (photoCover.ts). */
const IMAGE_RECIPE_SCHEMA = {
  ...READ_RECIPE_SCHEMA,
  properties: {
    ...READ_RECIPE_SCHEMA.properties,
    dish_photo: { type: 'string', enum: ['whole', 'part', 'none'] },
    dish_photo_box: {
      type: 'array',
      items: { type: 'number' },
      description: 'Only when dish_photo is "part": [left, top, right, bottom] of the dish photo, fractions 0-1.',
    },
  },
};

/**
 * A whole recipe from one photo takes Sonnet 35-50 s (Dec 2026), and OpenRouter's fallback to Sol about 75 s.
 * 45 s cut off a slow but working answer while the body was still arriving (7 Dec 2026).
 */
export const IMAGE_TIMEOUT_MS = 90_000;

/** What the photo model said about a photo of the dish in the image. Unchecked: photoCover.ts reads it. */
export interface DishPhotoAnswer {
  dish_photo?: unknown;
  dish_photo_box?: unknown;
}

/** `deadlineAt` (epoch ms) shortens the call's timeout when the request's own deadline is closer. */
export async function extractRecipeFromImage(
  input: {
    imageBase64: string;
    mimeType?: string;
    deadlineAt?: number;
  },
  generate: typeof generateLlmJson = generateLlmJson,
): Promise<{ recipe: LlmRecipe; usage: LlmUsageSnapshot | null; dishPhoto: DishPhotoAnswer }> {
  const { data, usage, durationMs } = await generate<LlmRecipe & DishPhotoAnswer>({
    systemPrompt: IMAGE_SYSTEM_PROMPT,
    parts: [
      {
        imageBase64: input.imageBase64,
        mimeType: input.mimeType ?? 'image/jpeg',
      },
      { text: 'Extract the recipe from this photo.' },
    ],
    responseSchema: IMAGE_RECIPE_SCHEMA,
    timeoutMs: stepTimeout(IMAGE_TIMEOUT_MS, input.deadlineAt),
    maxOutputTokens: TEXT_MAX_OUTPUT_TOKENS,
    kind: 'photo',
    context: 'recipeExtraction.ts: extractRecipeFromImage',
  });
  console.log('[extract] photo extract ok', { ms: durationMs, usage, dish_photo: data.dish_photo });
  const { dish_photo, dish_photo_box, ...recipe } = data;
  return { recipe: normalizeLlmRecipe(recipe), usage, dishPhoto: { dish_photo, dish_photo_box } };
}

const REPAIR_TIMEOUT_MS = 60_000;

const REPAIR_SYSTEM_PROMPT = `You repair an incomplete recipe extraction. Fill ONLY missing fields from the source text (and the current draft). Do not invent a different dish.

Rules:
- Keep the same dish identity, title spirit, and language as the current draft.
- If ingredients are missing, add them from the source. If steps are missing, write them from the source.
- Do not replace a complete ingredients or steps list with a different recipe.
- Never invent quantities, techniques, times, or equipment that are not in the source or draft.
${MEASUREMENT_RULES}
${PART_RULES}
${INSTRUCTION_RULES}
${TIME_RULES}
${CALORIE_RULES}
${TAG_RULES}
${LANGUAGE_RULE}
- If the sources still do not contain the missing parts, keep the draft and leave those lists empty rather than guessing.
- Return ONLY data matching the schema.`;

const REPAIR_SCHEMA = {
  ...RECIPE_SCHEMA,
  properties: {
    ...RECIPE_SCHEMA.properties,
    filled_summary: {
      type: 'string',
      description: 'One short sentence of what you filled in (English is fine).',
    },
  },
};

export async function repairPartialRecipe(input: {
  current: LlmRecipe;
  extraText?: string;
}): Promise<{
  recipe: LlmRecipe;
  usage: LlmUsageSnapshot | null;
  filledSummary: string;
}> {
  const draft = JSON.stringify(
    {
      title: input.current.title,
      servings: input.current.servings,
      ingredients: input.current.ingredients,
      instructions: input.current.instructions.map((step) => ({
        step: step.step,
        text: step.text,
      })),
      calories: input.current.calories ?? null,
      estimated_time_minutes: input.current.estimated_time_minutes ?? null,
      cost_estimate: input.current.cost_estimate ?? null,
      effort_level: input.current.effort_level ?? null,
      tags: input.current.tags ?? [],
      source_language: input.current.source_language,
    },
    null,
    2,
  );

  const extra = input.extraText?.trim()
    ? `\n\n--- SOURCE TEXT ---\n${truncate(input.extraText, MAX_DESCRIPTION_CHARS + MAX_CAPTIONS_CHARS)}`
    : '\n\nNo extra source text was available. Use only the current draft; do not invent missing parts.';

  const { data, usage, durationMs } = await generateLlmJson<
    LlmRecipe & { filled_summary?: string }
  >({
    systemPrompt: REPAIR_SYSTEM_PROMPT,
    parts: [
      {
        text: `Current incomplete recipe draft:\n${draft}${extra}\n\nFill missing ingredients and/or steps only.`,
      },
    ],
    responseSchema: REPAIR_SCHEMA,
    timeoutMs: REPAIR_TIMEOUT_MS,
    maxOutputTokens: TEXT_MAX_OUTPUT_TOKENS,
    kind: 'repair',
    context: 'recipeExtraction.ts: repairPartialRecipe',
  });

  const recipe = normalizeLlmRecipe(data);
  const modelSummary = typeof data.filled_summary === 'string' ? data.filled_summary.trim() : '';
  const filled = filledFieldsSummary(input.current, recipe);
  const filledSummary =
    modelSummary ||
    (filled.length > 0 ? `Filled: ${filled.join(', ')}.` : '');

  console.log('[extract] repair ok', { ms: durationMs, usage, filled });
  return { recipe, usage, filledSummary };
}

async function extractRecipeWithVideo(
  input: ExtractInput,
  deadlineAt?: number,
  step: {
    /** The clip's download, when it started before this step (beginVideoDownload). */
    prefetch?: VideoPrefetch | null;
    /** Gives the video call up (the text turned out to be the whole recipe). */
    signal?: AbortSignal;
    timings?: LadderTimings;
  } = {},
): Promise<{
  recipe: LlmRecipe;
  usage: LlmUsageSnapshot | null;
  usedInstagramVideoDownload?: boolean;
  /** The download used up the time the model call needed, so it wasn't made. */
  outOfTime?: boolean;
}> {
  const textContext = buildTextContext(input, {
    description: true,
    comments: true,
    captions: true,
  });

  const timings = step.timings ?? {};
  if (!input.videoUrl?.trim() && input.slideUrls?.length) {
    const slidesStarted = Date.now();
    try {
      return await extractRecipeFromSlides(input.platform, input.slideUrls, textContext, deadlineAt);
    } finally {
      timings.video_ms = Date.now() - slidesStarted;
    }
  }

  if (!input.videoUrl?.trim()) {
    console.log('[extract] video step — no videoUrl, falling back to text-only');
    return callExtractionModel(
      TEXT_SYSTEM_PROMPT,
      [{ text: textContext }],
      stepTimeout(TEXT_TIMEOUT_MS, deadlineAt),
      'text',
    );
  }

  const resolveStarted = Date.now();
  const downloadDeadline = deadlineAt === undefined ? undefined : deadlineAt - MIN_VIDEO_MS;
  // The Instagram fallback can chain a hosted resolve and a second download, so the download
  // is raced against the deadline too (an abandoned download finishes in the background).
  // Waiting for room in the worker's video budget stops at the same time.
  const prefetch = step.prefetch ?? null;
  const resolving = resolveVideoPart(input, { waitUntil: downloadDeadline, prefetched: prefetch?.download });
  const video = await beforeDeadline(resolving, downloadDeadline);
  // A YouTube link goes to the model as it is: there is no download to time.
  const sentAsLink = Boolean(video?.part && 'fileData' in video.part);
  if (!sentAsLink) {
    // An early download that was in before this step began took its own time, not the wait since then.
    const finishedAt = prefetch?.finishedAt() ?? null;
    timings.video_download_ms =
      prefetch && finishedAt !== null && finishedAt <= resolveStarted && !video?.usedInstagramVideoDownload
        ? finishedAt - prefetch.startedAt
        : Date.now() - (prefetch?.startedAt ?? resolveStarted);
  }
  if (video === null) {
    console.log('[extract] video download abandoned — out of time', {
      ms: Date.now() - resolveStarted,
    });
    // The abandoned download still holds its room in the budget when it lands.
    void resolving.then((late) => (late.part ? late.lease?.release() : undefined)).catch(() => {});
    return { recipe: EMPTY_RECIPE, usage: null, outOfTime: true };
  }
  if (!video.part) {
    // `too_large` with a long durationSeconds is the inline cap at work (PIN-100).
    console.log('[extract] skipping multimodal — no usable video', {
      reason: video.reason,
      platform: input.platform,
      durationSeconds: input.durationSeconds ?? null,
      ms: Date.now() - resolveStarted,
    });
    return {
      recipe: EMPTY_RECIPE,
      usage: null,
      usedInstagramVideoDownload: video.usedInstagramVideoDownload,
      // No room in the worker before the deadline: the same answer as running out of time.
      ...(video.reason === 'busy' ? { outOfTime: true } : {}),
    };
  }
  const callStarted = Date.now();
  try {
    // Given up while the clip was downloading: no call is made (and no 30 MB request body is built for it).
    if (step.signal?.aborted) return { recipe: EMPTY_RECIPE, usage: null };
    return await callVideoModel(input, video, textContext, resolveStarted, deadlineAt, step.signal);
  } finally {
    timings.video_ms = Date.now() - callStarted;
    video.lease?.release();
  }
}

/** The video step's model call, once the clip is in hand. */
async function callVideoModel(
  input: ExtractInput,
  video: Extract<ResolvedVideoPart, { part: LlmPart }>,
  textContext: string,
  resolveStarted: number,
  deadlineAt: number | undefined,
  signal?: AbortSignal,
): Promise<{
  recipe: LlmRecipe;
  usage: LlmUsageSnapshot | null;
  usedInstagramVideoDownload?: boolean;
  outOfTime?: boolean;
}> {
  const timeoutMs = stepTimeout(VIDEO_TIMEOUT_MS, deadlineAt);
  if (timeoutMs < MIN_VIDEO_MS) {
    console.log('[extract] multimodal call skipped — out of time', {
      timeoutMs,
      resolveMs: Date.now() - resolveStarted,
    });
    return {
      recipe: EMPTY_RECIPE,
      usage: null,
      usedInstagramVideoDownload: video.usedInstagramVideoDownload,
      outOfTime: true,
    };
  }

  console.log('[extract] multimodal call', {
    timeoutMs,
    inline: 'videoBytes' in video.part,
    bytes: video.bytes,
    durationSeconds: input.durationSeconds ?? null,
    resolveMs: Date.now() - resolveStarted,
  });

  const result = await callExtractionModel(
    VIDEO_SYSTEM_PROMPT,
    [video.part, { text: textContext }],
    timeoutMs,
    'video',
    signal,
  );
  return { ...result, usedInstagramVideoDownload: video.usedInstagramVideoDownload };
}

const SLIDES_SYSTEM_PROMPT = `You are a master chef. The pictures are the slides of one social media post, in order, with the
post's caption and comments below them. Extract the recipe they show.

Rules:
- Read every slide. A slideshow recipe is often written over the photos, one ingredient or step a slide ("1 cup brown
  sugar" over a measuring cup). Put the pieces together in order.
- Use ONLY what the slides, caption and comments show: do not guess or invent ingredients or steps.
- Include ingredients with measurements, and step-by-step instructions when present.
${MEASUREMENT_RULES}
${PART_RULES}
${INSTRUCTION_RULES}
- Estimate a cost tier from 1-3 dollar signs and an effort level when you can infer them.
${TIME_RULES}
${CALORIE_RULES}
${TAG_RULES}
${LANGUAGE_RULE}
- If the slides genuinely contain no recipe, set found_recipe to false and leave other fields empty.
${NOT_EATEN_RULE}
- Do NOT invent instructions if none are present: return what you found and leave instructions empty instead.
- Return ONLY data matching the schema.`;

/**
 * The video step for a photo post: its slides go to the photo model (the one that reads recipe cards for Snap),
 * with the caption and comments. Logged as the video step: the slides are the post's media, as a video would be.
 */
async function extractRecipeFromSlides(
  platform: Platform,
  slideUrls: string[],
  textContext: string,
  deadlineAt: number | undefined,
): Promise<{ recipe: LlmRecipe; usage: LlmUsageSnapshot | null; outOfTime?: boolean }> {
  const slides = await fetchSlides(slideUrls, slideReferer(platform));
  if (slides.length === 0) {
    console.log('[extract] slides step — no slide loaded, falling back to text-only');
    return callExtractionModel(
      TEXT_SYSTEM_PROMPT,
      [{ text: textContext }],
      stepTimeout(TEXT_TIMEOUT_MS, deadlineAt),
      'text',
    );
  }
  const timeoutMs = stepTimeout(IMAGE_TIMEOUT_MS, deadlineAt);
  if (timeoutMs < MIN_VIDEO_MS) {
    console.log('[extract] slides call skipped — out of time', { timeoutMs });
    return { recipe: EMPTY_RECIPE, usage: null, outOfTime: true };
  }
  console.log('[extract] slides call', { slides: slides.length, of: slideUrls.length, timeoutMs });
  const { data, usage, durationMs, model } = await generateLlmJson<LlmRecipe>({
    systemPrompt: SLIDES_SYSTEM_PROMPT,
    parts: [...slides, { text: textContext }],
    responseSchema: READ_RECIPE_SCHEMA,
    timeoutMs,
    maxOutputTokens: TEXT_MAX_OUTPUT_TOKENS,
    kind: 'photo',
    context: 'recipeExtraction.ts: extractRecipeFromSlides',
  });
  console.log('[extract] slides call ok', { model, ms: durationMs, usage });
  return { recipe: normalizeLlmRecipe(data), usage };
}

export function normalizeLlmRecipe(recipe: LlmRecipe): LlmRecipe {
  return {
    ...recipe,
    ingredients: mapDualIngredients(recipe.ingredients),
    instructions: normalizeInstructions(recipe.instructions ?? []),
  };
}

function normalizeInstructions(
  instructions: { step: number; text: string; timestamp_seconds?: number }[],
): LlmRecipe['instructions'] {
  return instructions.map((step, index) => {
    const normalized: LlmRecipe['instructions'][number] = {
      step: Number.isFinite(step.step) ? step.step : index + 1,
      text: step.text ?? '',
    };
    if (
      typeof step.timestamp_seconds === 'number' &&
      Number.isFinite(step.timestamp_seconds) &&
      step.timestamp_seconds >= 0
    ) {
      normalized.timestamp_seconds = Math.round(step.timestamp_seconds);
    }
    return normalized;
  });
}

async function callExtractionModel(
  systemPrompt: string,
  parts: LlmPart[],
  timeoutMs: number,
  kind: 'text' | 'video',
  signal?: AbortSignal,
  responseSchema: Record<string, unknown> = READ_RECIPE_SCHEMA,
): Promise<{ recipe: LlmRecipe; usage: LlmUsageSnapshot | null }> {
  const { data: recipe, usage, durationMs, model } = await generateLlmJson<LlmRecipe>({
    systemPrompt,
    parts,
    responseSchema,
    timeoutMs,
    maxOutputTokens: kind === 'video' ? VIDEO_MAX_OUTPUT_TOKENS : TEXT_MAX_OUTPUT_TOKENS,
    kind,
    context: 'recipeExtraction.ts: callExtractionModel',
    ...(signal ? { signal } : {}),
  });

  console.log('[extract] callExtractionModel ok', {
    kind,
    model,
    ms: durationMs,
    usage,
  });
  return { recipe: normalizeLlmRecipe(recipe), usage };
}

function safeUrlHost(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export function isLlmTimeout(err: unknown): boolean {
  return err instanceof FetchError && err.message.toLowerCase().includes('timedout=true');
}

function truncate(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars)}…`;
}

/** The comments as the model reads them: the creator's first, because they often hold the whole recipe. */
export function commentLines(comments: ExtractInput['topComments']): string {
  return [...comments]
    .sort((a, b) => Number(b.isCreator) - Number(a.isCreator))
    .slice(0, MAX_COMMENTS)
    .map((c, i) =>
      c.isCreator
        ? `${i + 1}. (from the video's creator) ${truncate(c.text, MAX_CREATOR_COMMENT_CHARS)}`
        : `${i + 1}. ${truncate(c.text, MAX_COMMENT_CHARS)}`
    )
    .join('\n');
}

export function buildTextContext(input: ExtractInput, sections: TextSections): string {
  const parts: string[] = [];
  parts.push('Extract the recipe from the sources below.');

  if (sections.description && input.description?.trim()) {
    parts.push(
      input.platform === 'web'
        ? `\n--- WEBPAGE CONTENT ---\n${truncate(input.description, MAX_DESCRIPTION_CHARS)}`
        : `\n--- VIDEO DESCRIPTION ---\n${truncate(input.description, MAX_DESCRIPTION_CHARS)}`,
    );
  }

  if (sections.comments && input.topComments.length > 0) {
    parts.push(
      `\n--- TOP COMMENTS ---\nThe full recipe is often posted here rather than in the description, especially for Shorts.\n${
        commentLines(input.topComments)
      }`,
    );
  }

  if (sections.captions && input.captions?.trim()) {
    parts.push(
      `\n--- VIDEO CAPTIONS / TRANSCRIPT ---\n${truncate(input.captions, MAX_CAPTIONS_CHARS)}`,
    );
  }

  if (sections.description === false && sections.comments === false && sections.captions) {
    parts.unshift('No description or comments were available — rely on the transcript below.');
  }

  return parts.join('\n');
}

/** @deprecated Use extractRecipeWithLadder — kept for import stability. */
export async function extractRecipeWithLlm(input: ExtractInput): Promise<LlmRecipe> {
  return (await extractRecipeWithLadder(input)).recipe;
}
