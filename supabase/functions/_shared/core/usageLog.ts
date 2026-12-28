import { type Db, toJson } from './supabaseAdmin.ts';

import {
  estimateLlmCostUsd,
  estimateScrapeCreatorsCostUsd,
  sumLlmUsages,
  type LlmUsageSnapshot,
} from '../llm/pricing.ts';

export interface UsageEventInput {
  userId?: string | null;
  guestInstallId?: string | null;
  action:
    | 'extract'
    | 'remix'
    | 'substitution'
    | 'translate'
    | 'repair'
    | 'fridge_match'
    | 'invent'
    | 'content_gate'
    | 'extract_gate'
    | 'appliances_backfill'
    /** A Hub card's diet check after publish, and its admin backfill (PIN-83). */
    | 'hub_diets'
    | 'hub_diets_backfill'
    /** The admin backfill of Library recipes' diets, for the meal plan (PIN-77). */
    | 'recipe_diets_backfill'
    /** A Library recipe's diet check when it is saved: an extract with no Hub card, or a written or edited recipe (PIN-77). */
    | 'recipe_diets'
    /** The same for a recipe's course: a Hub card's check, a Library recipe's, and the admin backfill of both (PIN-224). */
    | 'hub_courses'
    | 'recipe_courses'
    | 'courses_backfill'
    /** An extracted recipe translated into every app language in the background, for its Hub card and the cook's copy (PIN-77). */
    | 'recipe_translations'
    /** The admin backfill of protein, carbs and fat on cards and recipes saved before PIN-80. */
    | 'nutrition_backfill'
    /** fill-recipe-estimates: missing calories, time, cost and effort on full cards and recipes. */
    | 'estimates_sweep'
    /** Does an imported recipe make sense: ok, noted (it has notes for the cook) or failed (PIN-231). */
    | 'recipe_check'
    /** The admin check of Hub cards from before PIN-231. */
    | 'recipe_check_backfill'
    /** The admin backfill of how many pieces a recipe makes. */
    | 'pieces_backfill'
    /** The admin redo of cached translations made before TRANSLATION_VERSION (PIN-53). */
    | 'translation_backfill'
    /** The check before a card becomes a public Hub page: ok, rejected or failed (PIN-153). */
    | 'hub_moderation'
    /** Whether an extracted recipe became a Hub card: published, existing or skipped (with a reason). */
    | 'hub_publish'
    /** save-recipe-edit's Jev call: ok, blocked or jev_failed (PIN-79). */
    | 'recipe_edit_check'
    /** save-recipe-edit's background recalculation (PIN-79). */
    | 'recipe_edit_recalc'
    /** A blocked recipe page read through the page-reading service: ok, blocked or error (PIN-152). */
    | 'page_read'
    /** An AI picture for a Hub card published without a photo: ok or failed. */
    | 'recipe_image'
    /** One photo of a pantry scan: ok, not_kitchen, daily_limit or error (PIN-181). */
    | 'pantry_scan'
    /** One Ask Pinch request: read_<verdict>, ok, failed or error, with the steps in metadata (PIN-65). */
    | 'ask'
    /**
     * One Pinchat question: ok, fixed_words, fixed, declined, photo_rejected, photo_unclear, error, abandoned,
     * daily_limit or photo_limit. Numbers and outcomes only: never the question, the answer or the photo (PIN-245).
     */
    | 'recipe_chat'
    /** Suggested questions written for a recipe the first time Pinchat opens on it: ok or empty (PIN-245). */
    | 'recipe_chat_suggest'
    /** Search vectors for saved and changed recipes and Hub cards, and the admin backfill of older ones (PIN-117). */
    | 'recipe_embeddings'
    | 'recipe_embeddings_backfill'
    /** A search of a cook's Library by meaning that failed. The others are only counted, in ai_usage_daily (PIN-118). */
    | 'library_search'
    /** One Pinchat answer read aloud by the voice model: ok or error, with its language and length (PIN-245). */
    | 'recipe_chat_speak'
    /** One failed import looked at by the recovery agent: prepared, needs_you or waiting. No cook and no link (PIN-251). */
    | 'import_recovery';
  platform?: string | null;
  status: string;
  extractionSource?: string | null;
  usages?: LlmUsageSnapshot[];
  /** A call that reports its own cost (Jev) instead of token counts. */
  pricedCall?: { model: string; costUsd: number; promptTokens: number };
  scrapecreatorsCredits?: number;
  /** What the page-reading service charged (PIN-152). Counted in total_cost_usd only. */
  pageReaderCostUsd?: number;
  tokensCharged?: number;
  durationMs?: number | null;
  errorMessage?: string | null;
  metadata?: Record<string, unknown>;
}

export async function logUsageEvent(
  admin: Db | null,
  input: UsageEventInput,
): Promise<string | null> {
  if (!admin) return null;

  const summed = sumLlmUsages(input.usages ?? []);
  const scrapecreatorsCredits = input.scrapecreatorsCredits ?? 0;
  const scrapecreatorsCostUsd = estimateScrapeCreatorsCostUsd(scrapecreatorsCredits);
  const priced = input.pricedCall;
  const llmCostUsd = summed.llmCostUsd + (priced?.costUsd ?? 0);
  const totalCostUsd = llmCostUsd + scrapecreatorsCostUsd + Math.max(0, input.pageReaderCostUsd ?? 0);

  // One entry per model call, so the admin dashboard can attribute cost and
  // tokens to each model even when an extract made several calls.
  const llmCalls = [
    ...(input.usages ?? []).map((u) => ({
      kind: u.kind,
      model: u.model,
      prompt_tokens: u.promptTokenCount,
      output_tokens: u.candidatesTokenCount,
      thinking_tokens: u.thoughtsTokenCount,
      cost_usd: roundUsd(estimateLlmCostUsd(u)),
      cost_source: typeof u.costUsd === 'number' ? 'openrouter' : 'rate_table',
    })),
    ...(priced
      ? [
          {
            kind: input.action,
            model: priced.model,
            prompt_tokens: priced.promptTokens,
            output_tokens: 0,
            thinking_tokens: 0,
            cost_usd: roundUsd(priced.costUsd),
            cost_source: 'openrouter',
          },
        ]
      : []),
  ];

  const row = {
    user_id: input.userId ?? null,
    guest_install_id: input.guestInstallId ?? null,
    action: input.action,
    platform: input.platform ?? null,
    status: input.status,
    extraction_source: input.extractionSource ?? null,
    model: summed.model ?? priced?.model ?? null,
    prompt_tokens: summed.promptTokens + (priced?.promptTokens ?? 0),
    output_tokens: summed.outputTokens,
    thinking_tokens: summed.thinkingTokens,
    total_tokens: summed.totalTokens + (priced?.promptTokens ?? 0),
    gemini_cost_usd: roundUsd(llmCostUsd),
    scrapecreators_credits: scrapecreatorsCredits,
    scrapecreators_cost_usd: roundUsd(scrapecreatorsCostUsd),
    total_cost_usd: roundUsd(totalCostUsd),
    tokens_charged: input.tokensCharged ?? 0,
    duration_ms: input.durationMs ?? null,
    error_message: input.errorMessage ?? null,
    metadata: toJson(llmCalls.length > 0 ? { ...(input.metadata ?? {}), llm_calls: llmCalls } : (input.metadata ?? {})),
  };

  const { data, error } = await admin.from('ai_usage_events').insert(row).select('id').maybeSingle();
  if (error) {
    console.error('[usageLog] insert failed', error);
    return null;
  }
  return data?.id ?? null;
}

function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
