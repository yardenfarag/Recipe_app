import type { Db } from '../core/supabaseAdmin.ts';

import {
  currentUtcDate,
  refundDailyAiUsage,
  refundGuestDailyAiUsage,
  reserveDailyAiUsage,
  reserveGuestDailyAiUsage,
} from '../core/dailyAiUsage.ts';
import { generateLlmJson, resolveTaskModel } from '../llm/llmClient.ts';
import {
  type ClarifyingQuestion,
  cleanClarifyingText,
  MAX_OPTION_LENGTH,
  sanitizeClarifyingQuestions,
} from './clarifyingQuestions.ts';
import { fetchImageAsBase64 } from './persistThumbnail.ts';
import { linkShape } from './rejectedLink.ts';
import {
  CONTENT_GATE_DAILY_LIMIT,
  GUEST_CONTENT_GATE_DAILY_LIMIT,
  type LlmUsageSnapshot,
} from '../llm/pricing.ts';

export { CONTENT_GATE_DAILY_LIMIT, GUEST_CONTENT_GATE_DAILY_LIMIT };

export type ContentKind = 'written_recipe' | 'plated_dish' | 'mixed' | 'unrelated';

/** Where food is kept, when a photo shows that instead of a dish: the pantry scan's places. */
export const KITCHEN_PLACES = ['fridge', 'freezer', 'cupboard'] as const;
export type KitchenPlace = (typeof KITCHEN_PLACES)[number];

export type ClassifyContentInput = {
  imageBase64?: string | null;
  mimeType?: string;
  title?: string;
  description?: string;
  thumbnailUrl?: string | null;
  thumbnailReferer?: string | null;
};

/**
 * Ask clarifying questions only below this confidence, and only when the model wrote some
 * (ADR 035, PIN-64). Set by eval/clarify.ts: with the content_gate model, 0.8 got the most dishes
 * right while asking on 10% of clear photos or fewer.
 */
export const CLARIFY_CONFIDENCE_THRESHOLD = 0.8;
export const MAX_DISH_CANDIDATES = 3;

/** How sure the gate is of the dish, asked for only by Guess from a photo (`clarify` option). */
export type DishClarification = {
  /** 0–1, or null when the model gave no usable number. */
  confidence: number | null;
  /** Most likely first. */
  candidates: string[];
  questions: ClarifyingQuestion[];
};

export type ClassifyContentOptions = {
  /** Also rate the dish guess and write clarifying questions, in this language code. */
  clarify?: { language: string };
  /** Also ask, in a call of its own, if the photo shows the inside of a fridge, freezer or cupboard (classifyForGate). */
  spotKitchen?: boolean;
  /** Ask this model instead of the task's own (the second opinion). */
  model?: string;
};

export type ContentGateOk = {
  status: 'ok';
  kind: ContentKind;
  dishGuess: string;
  /** One per model call: two when a second model was asked. */
  usages: LlmUsageSnapshot[];
  /** Only when `clarify` was asked for and the content is food. */
  clarification?: DishClarification;
  /** Only with `spotKitchen`: the photo shows where food is kept, so it is turned away (`unrelated`). */
  kitchenPlace?: KitchenPlace;
  /** Turned away (`unrelated`) as something made for the body or the home, like a body scrub: the apps say so. */
  notEaten?: boolean;
  /** Set when the first model said "unrelated" and another model was asked (see runContentGate). */
  secondOpinion?: SecondOpinion;
};

export type SecondOpinion = {
  /** The model that said "unrelated" first. */
  firstModel: string;
  /** The model asked second, and its answer (null when that call failed). */
  model: string;
  kind: ContentKind | null;
};

export type ContentGateResult =
  | ContentGateOk
  | { status: 'limited' }
  | { status: 'error'; error: string };

const KINDS: ContentKind[] = ['written_recipe', 'plated_dish', 'mixed', 'unrelated'];

const SYSTEM_PROMPT = `You decide whether content can become a cooking recipe.

Allow only food, meals, drinks, desserts, snacks, cookable ingredients, written recipes (cookbook pages, cards, screenshots), or cooking/plating videos. Homemade food or treats for dogs or cats count too, but only when there is a recipe: ingredients or steps you can read, or someone making them.

Reject people with no food, pets and other animals with no recipe (playing, posing, eating, or next to shop-bought pet food), landscapes, memes, products, documents, UI screenshots, NSFW, DIY, vehicles, and random objects. A person holding a plate of food is allow. A pet in the picture doesn't change the answer: a readable recipe is still a recipe, and a pet alone is still unrelated.

Reject anything made to be put on the body or used in the home instead of eaten or drunk, even when it has ingredients, amounts and steps and is made of food (coffee, sugar, oil, honey, oats): body scrubs, face and hair masks, creams, soap, shampoo, perfume, candles, slime, cleaning products. Go by what it is for: a spice rub for meat, a marinade or a cooking oil is food.

kind:
- written_recipe: readable recipe text (ingredients/steps), for people or for pets, is the main content
- plated_dish: a dish, drink, or dessert with no readable recipe
- mixed: food plus visible recipe text
- unrelated: not something we can make a recipe from

dish_guess: short name of the dish or drink when kind is not unrelated, else empty.
not_eaten: true only when kind is unrelated because it is something to make for the body or the home (a scrub, soap, a cleaner), else false. A person, a pet, a meme or an advert is false.
Return ONLY data matching the schema.`;

const SCHEMA = {
  type: 'object',
  properties: {
    kind: {
      type: 'string',
      enum: KINDS,
    },
    dish_guess: { type: 'string' },
    not_eaten: { type: 'boolean' },
  },
  required: ['kind', 'dish_guess', 'not_eaten'],
};

function clarifyPrompt(language: string): string {
  const code = /^[a-z]{2}$/i.test(language.trim()) ? language.trim().toLowerCase() : 'en';
  return `

Also say how sure you are of the dish, for a cook who will write its recipe.
confidence: 0 to 1, how likely dish_guess is the right dish.
candidates: your 1-${MAX_DISH_CANDIDATES} most likely dishes, most likely first, as short names.
questions: ask only when the candidates would be cooked clearly differently (a different main ingredient or protein, cooking method, sweet vs savoury, or cuisine). Then write 1-3 short multiple-choice questions whose 2-4 options come from the candidates. Never ask about garnish, plating or small details. Most photos need no questions: return [] when one dish is clearly most likely, or when the candidates would be cooked the same way.
Write candidates, questions and options in language code "${code}". Keep each question under 80 characters and each option under 40.
When kind is unrelated: confidence 0, candidates [], questions [].`;
}

const CLARIFY_SCHEMA = {
  type: 'object',
  properties: {
    ...SCHEMA.properties,
    confidence: { type: 'number' },
    candidates: { type: 'array', items: { type: 'string' } },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
        },
        required: ['question', 'options'],
      },
    },
  },
  required: [...SCHEMA.required, 'confidence', 'candidates', 'questions'],
};

const KITCHEN_PROMPT = `You say whether a photo shows the place where someone keeps their food at home.

kitchen_place:
- fridge: inside an open refrigerator or its door. Signs: white or clear plastic walls, glass or wire shelves, a light or temperature dial, and cold food such as milk, juice, yogurt, cheese, eggs, sauces or leftovers in tubs
- freezer: inside an open freezer. Signs: frost, frozen bags and boxes, ice
- cupboard: groceries on the shelves or in the drawers of a kitchen cupboard or pantry. Signs: wood or painted shelves with dry food, cans, jars, spices or cereal, nothing chilled
- none: anything else. A dish, a drink, a recipe or its page, a person, or ingredients on a table or counter is none, even in a kitchen. So are a shop or food stall, an empty kitchen, a closed fridge, tools and cleaning products

Return ONLY data matching the schema.`;

const KITCHEN_SCHEMA = {
  type: 'object',
  properties: { kitchen_place: { type: 'string', enum: ['none', ...KITCHEN_PLACES] } },
  required: ['kitchen_place'],
};

/** It runs beside the food check, so it must not hold a Snap up when a model stalls. */
const KITCHEN_TIMEOUT_MS = 8_000;

export type KitchenAnswer = { place: KitchenPlace | null; usages: LlmUsageSnapshot[] };

/**
 * The fridge, freezer or cupboard a photo shows, or null. A call of its own because the food check calls about a third
 * of these photos a dish or a recipe, and asking it both at once made it turn real dishes away (eval/kitchenPhoto.ts).
 * Never throws: with no answer the food check stands alone.
 */
export async function askKitchenPlace(input: { imageBase64: string; mimeType?: string }): Promise<KitchenAnswer> {
  try {
    const { data, usage } = await generateLlmJson<Record<string, unknown>>({
      systemPrompt: KITCHEN_PROMPT,
      parts: [{ imageBase64: input.imageBase64, mimeType: input.mimeType ?? 'image/jpeg' }, { text: 'Where is this?' }],
      responseSchema: KITCHEN_SCHEMA,
      timeoutMs: KITCHEN_TIMEOUT_MS,
      maxOutputTokens: 256,
      kind: 'kitchen_photo',
      context: 'contentGate.ts: askKitchenPlace',
    });
    return { place: KITCHEN_PLACES.find((p) => p === data.kitchen_place) ?? null, usages: usage ? [usage] : [] };
  } catch (err) {
    console.warn('[content-gate] kitchen question failed; the food check stands alone', {
      error: err instanceof Error ? err.message.slice(0, 200) : String(err),
    });
    return { place: null, usages: [] };
  }
}

/** The food check, and beside it the kitchen question for a photo when `spotKitchen` is on. */
export async function classifyForGate(
  input: ClassifyContentInput,
  options: ClassifyContentOptions = {},
  deps = { check: classifyWithSecondOpinion, spot: askKitchenPlace },
): Promise<Omit<ContentGateOk, 'status'>> {
  const imageBase64 = input.imageBase64?.trim();
  if (!options.spotKitchen || !imageBase64) return deps.check(input, options);
  const [food, kitchen] = await Promise.all([
    deps.check(input, options),
    deps.spot({ imageBase64, mimeType: input.mimeType }),
  ]);
  const usages = [...food.usages, ...kitchen.usages];
  if (!kitchen.place) return { ...food, usages };
  return {
    kind: 'unrelated',
    dishGuess: '',
    usages,
    kitchenPlace: kitchen.place,
    ...(food.secondOpinion ? { secondOpinion: food.secondOpinion } : {}),
  };
}

/** Reads the clarify fields of a gate answer. Never throws: missing or invalid parts come back empty. */
export function parseDishClarification(data: Record<string, unknown>): DishClarification {
  const rawConfidence = data.confidence;
  const confidence =
    typeof rawConfidence === 'number' && Number.isFinite(rawConfidence)
      ? Math.min(1, Math.max(0, rawConfidence))
      : null;

  const candidates: string[] = [];
  if (Array.isArray(data.candidates)) {
    for (const raw of data.candidates) {
      const name = cleanClarifyingText(raw, MAX_OPTION_LENGTH);
      if (!name || candidates.some((c) => c.toLocaleLowerCase() === name.toLocaleLowerCase())) continue;
      candidates.push(name);
      if (candidates.length === MAX_DISH_CANDIDATES) break;
    }
  }

  return { confidence, candidates, questions: sanitizeClarifyingQuestions(data.questions) };
}

/**
 * ADR 035 D1: ask only when the gate is unsure *and* the candidates would make different recipes.
 * The model signals the second by writing questions. With no usable confidence we guess as today.
 * `threshold` is for the eval's sweep; production uses the default.
 */
export function shouldAskClarifyingQuestions(
  clarification: DishClarification | undefined,
  threshold = CLARIFY_CONFIDENCE_THRESHOLD,
): boolean {
  if (!clarification || clarification.confidence === null) return false;
  return (
    clarification.confidence < threshold &&
    clarification.candidates.length >= 2 &&
    clarification.questions.length > 0
  );
}

export type InventGatePlan = {
  runGate: boolean;
  clarify: boolean;
  /**
   * The food check already passed (Extract → "Guess instead?") and the gate runs only to ask.
   * Its verdict on food then doesn't count: a limit, an error or "unrelated" all mean guess as before.
   */
  onlyToAsk: boolean;
};

/** ADR 035 D2, D5: only photos, only from an app that can show questions, and only once. */
export function mayAskClarifyingQuestions(opts: {
  platform: string;
  canClarify: boolean;
  questionsDone: boolean;
}): boolean {
  return opts.platform === 'photo' && opts.canClarify && !opts.questionsDone;
}

/**
 * Whether invent-recipe runs the content gate, and with clarifying questions (ADR 035).
 * A photo from an app that can show questions is checked even after an earlier food check
 * (the Extract → "Guess instead?" offer, D7), unless its questions are already done.
 * Every other request is planned exactly as before PIN-64.
 */
export function planInventGate(opts: {
  platform: string;
  alreadyGated: boolean;
  thinSocialPost: boolean;
  canClarify: boolean;
  questionsDone: boolean;
}): InventGatePlan {
  if (mayAskClarifyingQuestions(opts)) return { runGate: true, clarify: true, onlyToAsk: opts.alreadyGated };
  return { runGate: !opts.alreadyGated && !opts.thinSocialPost, clarify: false, onlyToAsk: false };
}

/** The content kind invent-recipe acts on after the gate ran (D7: a re-check only to ask can't reject). */
export function inventKindAfterGate(plan: InventGatePlan, kind: ContentKind): ContentKind {
  return plan.onlyToAsk && kind === 'unrelated' ? 'plated_dish' : kind;
}

/**
 * Whether a clarify check that failed is run again as the plain food check, so asking never fails a
 * photo that was guessed before. On "Guess instead?" (`onlyToAsk`) the food check already passed,
 * so a failure there just guesses.
 */
export function retriesPlainGateOnError(plan: InventGatePlan): boolean {
  return plan.clarify && !plan.onlyToAsk;
}

/**
 * The usage-log status of the gate's verdict. An "unrelated" that a re-check only to ask overrode
 * goes on to a charged recipe, so it is logged apart from real rejections.
 */
export function inventGateLogStatus(plan: InventGatePlan, kind: ContentKind): 'ok' | 'rejected' | 'overridden' {
  if (kind !== 'unrelated') return 'ok';
  return inventKindAfterGate(plan, kind) === 'unrelated' ? 'rejected' : 'overridden';
}

/**
 * The input with its thumbnail downloaded into `imageBase64` when the gate will look at it, so a
 * second model call doesn't download it again. A caption or page already gives the classifier
 * enough to work with; downloading a thumbnail and sending it as vision adds a round trip. `longTextToo`
 * downloads it anyway, for the second opinion.
 */
export async function withGateImage(
  input: ClassifyContentInput,
  { longTextToo = false, fetchImage = fetchImageAsBase64 } = {},
): Promise<ClassifyContentInput> {
  if (input.imageBase64?.trim() || !input.thumbnailUrl?.trim()) return input;
  const textLen = (input.title?.trim().length ?? 0) + (input.description?.trim().length ?? 0);
  if (textLen >= 280 && !longTextToo) return { ...input, thumbnailUrl: null };
  const fetched = await fetchImage({
    sourceUrl: input.thumbnailUrl,
    referer: input.thumbnailReferer ?? undefined,
  });
  return fetched
    ? { ...input, imageBase64: fetched.base64, mimeType: fetched.mimeType, thumbnailUrl: null }
    : { ...input, thumbnailUrl: null };
}

export type ClassifiedContent = {
  kind: ContentKind;
  dishGuess: string;
  usage: LlmUsageSnapshot | null;
  /** The model that answered (a fallback when the first one failed). */
  model: string;
  clarification?: DishClarification;
  notEaten?: boolean;
};

export async function classifyContent(
  rawInput: ClassifyContentInput,
  options: ClassifyContentOptions = {},
): Promise<ClassifiedContent> {
  const input = await withGateImage(rawInput);
  const imageBase64 = input.imageBase64?.trim() || null;
  const mimeType = input.mimeType ?? 'image/jpeg';

  const textBits: string[] = [];
  if (input.title?.trim()) textBits.push(`Title: ${input.title.trim().slice(0, 200)}`);
  if (input.description?.trim()) {
    textBits.push(`Caption or page text:\n${input.description.trim().slice(0, 2500)}`);
  }
  const text =
    textBits.join('\n\n') ||
    (imageBase64
      ? 'Classify the attached image.'
      : 'No image and almost no text. If this is a cooking or food video/page, mark plated_dish. Only mark unrelated when the text is clearly not food.');

  const parts: Array<{ text: string } | { imageBase64: string; mimeType: string }> = [];
  if (imageBase64) {
    parts.push({ imageBase64, mimeType });
  }
  parts.push({ text });

  const clarify = options.clarify;
  const { data, usage, model } = await generateLlmJson<Record<string, unknown>>({
    systemPrompt: clarify ? SYSTEM_PROMPT + clarifyPrompt(clarify.language) : SYSTEM_PROMPT,
    parts,
    responseSchema: clarify ? CLARIFY_SCHEMA : SCHEMA,
    timeoutMs: options.model ? SECOND_OPINION_TIMEOUT_MS : 20_000,
    // Mistral answers in about 1 s (5 s at the slowest, Dec 2026); a call still waiting is stalled, so the
    // fallback gets the rest of the time (10 Dec 2026: a stalled call used all 20 s and the import failed).
    ...(options.model ? {} : { attemptTimeoutMs: clarify ? CLARIFY_ATTEMPT_TIMEOUT_MS : GATE_ATTEMPT_TIMEOUT_MS }),
    maxOutputTokens: (clarify ? 700 : 256) + INKLING_EXTRA_TOKENS,
    kind: 'content_gate',
    context: 'contentGate.ts: classifyContent',
    ...(options.model ? { model: options.model } : {}),
  });

  const kind = KINDS.includes(data.kind as ContentKind)
    ? (data.kind as ContentKind)
    : 'mixed';
  const dishGuess =
    kind === 'unrelated'
      ? ''
      : typeof data.dish_guess === 'string'
        ? data.dish_guess.trim().slice(0, 80)
        : '';

  if (kind === 'unrelated') return { kind, dishGuess, usage, model, ...(data.not_eaten === true ? { notEaten: true } : {}) };
  if (!clarify) return { kind, dishGuess, usage, model };
  return { kind, dishGuess, usage, model, clarification: parseDishClarification(data) };
}

/** The usage-log fields for a second opinion, so rejections both models agreed on can be told apart. */
export function secondOpinionMetadata(opinion: SecondOpinion | undefined): Record<string, unknown> {
  if (!opinion) return {};
  return {
    second_opinion: { first_model: opinion.firstModel, model: opinion.model, kind: opinion.kind },
  };
}

/**
 * Why a post was turned away, for the admin Logs: "not food", a web page's site (never whose page), and whether the
 * second model had no answer, so the first one stood alone.
 */
export function gateRejectionReason(
  platform: string,
  url: string,
  opinion: SecondOpinion | undefined,
  kitchenPlace?: KitchenPlace,
  notEaten = false,
): string {
  if (kitchenPlace) return `not a dish: ${kitchenPlace} photo`;
  const where = platform === 'web' ? `: ${linkShape(url)}` : '';
  return `not food${notEaten ? ' (for the body or the home)' : ''}${where}${opinion && opinion.kind === null ? ' (the second check gave no answer)' : ''}`;
}

/** The second opinion is a short call; it must not double how long a rejection takes. */
const SECOND_OPINION_TIMEOUT_MS = 12_000;
/**
 * Inkling writes before it answers: with a cover to look at, 256 tokens ran out and it answered nothing. Every
 * check gets the room, not only a second opinion: Inkling also steps in when Mistral stalls, inside the same call
 * (27 Dec 2026). Mistral stops when it has answered, so it costs nothing there.
 */
const INKLING_EXTRA_TOKENS = 1024;

/** How long the first gate model gets before its fallback is asked. Asking also writes questions: more time. */
const GATE_ATTEMPT_TIMEOUT_MS = 8_000;
const CLARIFY_ATTEMPT_TIMEOUT_MS = 12_000;

/**
 * The gate model to ask when `answeredBy` said "unrelated": the first of the task's models that
 * didn't answer. Null when there is no other model.
 */
export function secondOpinionModel(answeredBy: string): string | null {
  const task = resolveTaskModel('content_gate');
  const others = [task.model, ...task.fallbacks].filter(
    (m) => answeredBy !== m && !answeredBy.startsWith(`${m}-`),
  );
  return others[0] ?? null;
}

/**
 * One model's "unrelated" turns real food away: on 8 Dec 2026 Mistral Small called a pickle reel
 * unrelated three times out of three, and Inkling did the same to a cheesecake recipe one time in
 * three. They never failed on the same post. So a rejection is checked once by the other model,
 * and the post is turned away only when both agree. This adds a call only to rejections (about 5%).
 * When the second call fails, the first answer stands, as before.
 *
 * The second model also sees the cover when the text was long enough to leave it out. A video's text
 * includes what is heard, which may say nothing about the food: on 27 Dec 2026 a pecan cake over a
 * Quran recitation was turned away by both models, neither having seen the cake.
 */
export async function classifyWithSecondOpinion(
  input: ClassifyContentInput,
  options: ClassifyContentOptions = {},
  classify: typeof classifyContent = classifyContent,
  addCover: typeof withGateImage = withGateImage,
): Promise<Omit<ContentGateOk, 'status'>> {
  const withImage = await withGateImage(input);
  const first = await classify(withImage, options);
  const usages = first.usage ? [first.usage] : [];
  const firstResult = {
    kind: first.kind,
    dishGuess: first.dishGuess,
    usages,
    ...(first.clarification ? { clarification: first.clarification } : {}),
    ...(first.notEaten ? { notEaten: true } : {}),
  };
  if (first.kind !== 'unrelated') return firstResult;

  const model = secondOpinionModel(first.model);
  if (!model) return firstResult;
  let second: ClassifiedContent;
  try {
    const withCover = withImage.imageBase64 ? withImage : await addCover(input, { longTextToo: true });
    second = await classify(withCover, { ...options, model });
  } catch (err) {
    console.warn('[content-gate] second opinion failed; the first answer stands', {
      model,
      error: err instanceof Error ? err.message.slice(0, 200) : String(err),
    });
    return { ...firstResult, secondOpinion: { firstModel: first.model, model, kind: null } };
  }
  if (second.usage) usages.push(second.usage);
  const secondOpinion = { firstModel: first.model, model: second.model, kind: second.kind };
  console.log('[content-gate] second opinion', secondOpinion);
  // Either model may be the one that saw what it is for.
  if (second.kind === 'unrelated') return { ...firstResult, ...(second.notEaten ? { notEaten: true } : {}), secondOpinion };
  return {
    kind: second.kind,
    dishGuess: second.dishGuess,
    usages,
    ...(second.clarification ? { clarification: second.clarification } : {}),
    secondOpinion,
  };
}

export async function runContentGate(opts: {
  admin: Db;
  userId: string | null;
  guestInstallId: string | null;
  input: ClassifyContentInput;
  options?: ClassifyContentOptions;
}): Promise<ContentGateResult> {
  const { admin, userId, guestInstallId, input, options } = opts;
  const usageDate = currentUtcDate();
  const reserved = userId
    ? await reserveDailyAiUsage(admin, userId, 'content_gate', CONTENT_GATE_DAILY_LIMIT, usageDate)
    : await reserveGuestDailyAiUsage(
        admin,
        guestInstallId!,
        'content_gate',
        GUEST_CONTENT_GATE_DAILY_LIMIT,
        usageDate,
      );

  if (reserved === 'error') return { status: 'error', error: 'gate_unavailable' };
  if (reserved === 'limited') return { status: 'limited' };

  try {
    const classified = await classifyForGate(input, options);
    return { status: 'ok', ...classified };
  } catch (err) {
    if (userId) {
      await refundDailyAiUsage(admin, userId, 'content_gate', usageDate);
    } else if (guestInstallId) {
      await refundGuestDailyAiUsage(admin, guestInstallId, 'content_gate', usageDate);
    }
    return {
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function thumbnailRefererForPlatform(
  platform: string,
): string | undefined {
  if (platform === 'instagram') return 'https://www.instagram.com/';
  if (platform === 'tiktok') return 'https://www.tiktok.com/';
  if (platform === 'facebook') return 'https://www.facebook.com/';
  return undefined;
}

export function buildContentGateInput(opts: {
  imageBase64?: string | null;
  mimeType?: string;
  platform: string;
  contentId?: string | null;
  meta?: {
    title?: string;
    description?: string;
    captions?: string;
    thumbnailUrl?: string;
  } | null;
  youtubeThumbnailUrl?: string | null;
}): ClassifyContentInput {
  const { imageBase64, mimeType, platform, contentId, meta, youtubeThumbnailUrl } = opts;
  const title = meta?.title?.trim() || undefined;
  const description = [meta?.description, meta?.captions].filter(Boolean).join('\n\n');
  return {
    imageBase64,
    mimeType,
    title,
    description: description || undefined,
    thumbnailUrl:
      meta?.thumbnailUrl ??
      (platform === 'youtube' && contentId ? youtubeThumbnailUrl ?? null : null),
    thumbnailReferer: thumbnailRefererForPlatform(platform),
  };
}

/**
 * Whether extract-recipe stops at "looks like a dish" and offers Guess the recipe, instead of reading.
 *
 * The food check sees only the cover and the caption, so it calls many cooking videos a plated dish. A
 * post with a video the ladder can watch is read instead: in the 30 days to 9 Dec 2026, "Extract anyway"
 * on such posts found a full recipe 37 times in 42, and a guess costs more than a video read. If the read
 * finds nothing it is free, and the `no_recipe` answer still offers the guess. A post with nothing more
 * to read (a photo, a page, a video over the length limit with no recipe text) still stops here.
 */
export function stopsAtLooksLikeDish(opts: {
  kind: ContentKind;
  forceExtract: boolean;
  /** A video over the length limit, with no caption or comments to read instead. */
  tooLongNoText: boolean;
  /** The post has a video the ladder can watch (hasWatchableVideo). */
  watchableVideo: boolean;
}): boolean {
  if (opts.forceExtract) return false;
  if (opts.tooLongNoText) return true;
  return opts.kind === 'plated_dish' && !opts.watchableVideo;
}

/** IG/TikTok/Facebook/Pinterest posts with no thumbnail and no caption cannot be classified; let video/extract proceed. */
export function shouldSkipThinSocialGate(opts: {
  platform: string;
  imageBase64?: string | null;
  contentId?: string | null;
  meta?: {
    title?: string;
    description?: string;
    captions?: string;
    thumbnailUrl?: string;
  } | null;
}): boolean {
  const { platform, imageBase64, meta } = opts;
  if (imageBase64?.trim()) return false;
  if (platform !== 'instagram' && platform !== 'tiktok' && platform !== 'facebook' && platform !== 'pinterest') {
    return false;
  }
  const hasText = Boolean(
    meta?.title?.trim() || meta?.description?.trim() || meta?.captions?.trim(),
  );
  if (hasText || meta?.thumbnailUrl?.trim()) return false;
  return true;
}
