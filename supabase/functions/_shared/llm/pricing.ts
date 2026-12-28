/** Gemini 3.5 Flash paid rates (USD per 1M tokens). */
export const GEMINI_INPUT_USD_PER_M = 1.5;
export const GEMINI_OUTPUT_USD_PER_M = 9.0;

/** Gemini 3.1 Flash-Lite paid rates (USD per 1M tokens). */
export const GEMINI_FAST_INPUT_USD_PER_M = 0.25;
export const GEMINI_FAST_OUTPUT_USD_PER_M = 1.5;

/** Conservative ScrapeCreators credit cost from the $47 / 25k pack. */
export const SCRAPECREATORS_USD_PER_CREDIT = 0.00188;

/** One recipe credit funds one successful, uncached extraction. */
export const TOKEN_COST_EXTRACT = 1;
/** Remix is free and capped per recipe. */
export const TOKEN_COST_REMIX = 0;
/** Lifetime free remixes per saved recipe or unsaved source URL. */
export const RECIPE_REMIX_LIMIT = 5;

/** Unused: guests can't extract (extract-recipe/invent-recipe return auth_required). */
export const GUEST_EXTRACT_LIMIT = 3;
/** Calendar-month extracts for signed-in Free users (UTC YYYY-MM). */
export const FREE_MONTHLY_EXTRACT_LIMIT = 10;
/** @deprecated Use FREE_MONTHLY_EXTRACT_LIMIT. */
export const FREE_EXTRACT_LIMIT = FREE_MONTHLY_EXTRACT_LIMIT;
/** Remix calls per signed-in user per UTC day, including kitchen auto-apply. */
export const REMIX_DAILY_LIMIT = 40;
/**
 * Recipe saves per signed-in user per UTC day that recalculate AI estimates after a hand edit or
 * a written recipe (PIN-79, ADR 018). Free; past the cap the content still saves.
 */
export const RECIPE_EDIT_DAILY_LIMIT = 40;
/** Free fridge-match vision calls per UTC day (signed-in). */
export const FRIDGE_MATCH_DAILY_LIMIT = 8;
/** Free fridge-match vision calls per UTC day (guest install). */
export const GUEST_FRIDGE_MATCH_DAILY_LIMIT = 3;
/**
 * Pantry scan photos per signed-in user per UTC day (PIN-181). A full setup is 4–10 photos; at about $0.013 a
 * photo (bake-off, 26 Nov 2026) the cap holds one person to about $0.33 a day. A photo that isn't a kitchen
 * gives its use back.
 */
export const PANTRY_SCAN_DAILY_LIMIT = 25;
/** Cheap food-gate classifies per UTC day (signed-in). */
export const CONTENT_GATE_DAILY_LIMIT = 40;
/** Readings of an Ask Pinch ask per user per day, apart from the photo gate's (ADR 045). */
export const ASK_READ_DAILY_LIMIT = 40;
/**
 * Library searches by meaning per user per UTC day (PIN-118). Free: 300 cost less than a tenth of a cent. It is there
 * for a script gone wild, not for a cook; past it the app's word search still works.
 */
export const LIBRARY_SEARCH_DAILY_LIMIT = 300;
/** Cheap food-gate classifies per UTC day (guest install). */
export const GUEST_CONTENT_GATE_DAILY_LIMIT = 12;
export interface LlmUsageSnapshot {
  model: string;
  kind: string;
  promptTokenCount: number;
  candidatesTokenCount: number;
  thoughtsTokenCount: number;
  totalTokenCount: number;
  /** Exact USD cost from OpenRouter's `usage.cost`. Preferred over the rate table. */
  costUsd?: number;
}

/**
 * USD per 1M tokens, used only when OpenRouter did not return `usage.cost`.
 * Rates from OpenRouter's model API, 6 Oct 2026 (docs/research/05-llm-per-task.md); the 23 Nov 2026
 * bake-off models added from the same API that day. First match wins, so specific names come first.
 */
const OPENROUTER_RATES: Array<{ match: string; input: number; output: number }> = [
  { match: 'gpt-6.2-sol', input: 2.0, output: 10.0 },
  { match: 'gpt-6.1-sol', input: 2.0, output: 10.0 },
  { match: 'gpt-6-luna', input: 0.1, output: 0.5 },
  { match: 'gpt-5.4-nano', input: 0.2, output: 1.25 },
  { match: 'gpt-4.1-mini', input: 0.4, output: 1.6 },
  { match: 'claude-sonnet-5.5', input: 2.0, output: 10.0 },
  { match: 'claude-haiku-5.5', input: 0.1, output: 0.5 },
  { match: 'claude', input: 3.0, output: 15.0 },
  { match: 'inkling-2-mini', input: 0.07, output: 0.3 },
  { match: 'muse-ember', input: 0.1, output: 0.5 },
  { match: 'mistral-small', input: 0.15, output: 0.6 },
  { match: 'qwen3.8-omni-flash', input: 0.15, output: 0.47 },
  { match: 'qwen3.8-flash', input: 0.15, output: 0.47 },
  { match: 'gemini-3.5-flash-lite', input: 0.3, output: 2.5 },
  { match: 'gemini-3.5-flash', input: GEMINI_INPUT_USD_PER_M, output: GEMINI_OUTPUT_USD_PER_M },
  { match: 'flash-lite', input: 0.1, output: 0.4 },
  { match: 'gemini-2.5-flash', input: 0.3, output: 2.5 },
];

export function llmRatesForModel(model: string): { input: number; output: number } {
  const id = model.toLowerCase();
  for (const rate of OPENROUTER_RATES) {
    if (id.includes(rate.match)) return { input: rate.input, output: rate.output };
  }
  return { input: GEMINI_INPUT_USD_PER_M, output: GEMINI_OUTPUT_USD_PER_M };
}

export function estimateLlmCostUsd(usage: LlmUsageSnapshot): number {
  if (typeof usage.costUsd === 'number' && Number.isFinite(usage.costUsd)) {
    return Math.max(0, usage.costUsd);
  }
  const rates = llmRatesForModel(usage.model);
  const input = usage.promptTokenCount;
  // Google bills thinking tokens at the output rate.
  const output = usage.candidatesTokenCount + usage.thoughtsTokenCount;
  return (input * rates.input + output * rates.output) / 1_000_000;
}

export function estimateScrapeCreatorsCostUsd(credits: number): number {
  return Math.max(0, credits) * SCRAPECREATORS_USD_PER_CREDIT;
}

export function sumLlmUsages(usages: LlmUsageSnapshot[]): {
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  llmCostUsd: number;
  model: string | null;
} {
  let promptTokens = 0;
  let outputTokens = 0;
  let thinkingTokens = 0;
  let totalTokens = 0;
  let llmCostUsd = 0;
  let model: string | null = null;

  for (const usage of usages) {
    promptTokens += usage.promptTokenCount;
    outputTokens += usage.candidatesTokenCount;
    thinkingTokens += usage.thoughtsTokenCount;
    totalTokens += usage.totalTokenCount;
    llmCostUsd += estimateLlmCostUsd(usage);
    model = usage.model;
  }

  return { promptTokens, outputTokens, thinkingTokens, totalTokens, llmCostUsd, model };
}

/** Rough credit estimates when the provider does not return exact debit counts. */
export function estimateScrapeCredits(platform: string | null | undefined, usedVideoDownload: boolean): number {
  if (platform === 'instagram') {
    return usedVideoDownload ? 11 : 1;
  }
  if (platform === 'tiktok') {
    return 2;
  }
  if (platform === 'pinterest') {
    // The pin page and the site it links to are read directly (PIN-70). A Firecrawl read is logged on its own.
    return 0;
  }
  if (platform === 'facebook') {
    // Post plus comments. A photo post skips the comments call, so this rounds up.
    return 2;
  }
  return 0;
}
