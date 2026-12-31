/**
 * Reads a link the way an import does (the platform's reader, then the content ladder and the missing details), for the
 * recovery agent (PIN-251, ADR 055). It charges nobody, publishes nothing to the Hub and saves nothing: the recipe goes
 * back as the row it would be saved as.
 */
import { FetchError } from '../core/errors.ts';
import { extractVideoIdForPlatform } from '../core/recipeLookup.ts';
import { classifyLlmRecipe } from '../extraction/classifyRecipe.ts';
import { fetchErrorInfo } from '../extraction/fetchErrorMessage.ts';
import { canonicalOriginalUrl, fetchPlatformMeta, resolveThumbnail } from '../extraction/inventLink.ts';
import type { PageReadEvent } from '../extraction/pageReader.ts';
import { detectPlatform } from '../extraction/platform.ts';
import { extractRecipeWithLadder } from '../extraction/recipeExtraction.ts';
import { estimateScrapeCredits, type LlmUsageSnapshot } from '../llm/pricing.ts';
import { blankAmountRows } from '../recipes/amountGuess.ts';
import { normalizeStoredCalories } from '../recipes/calories.ts';
import { guessAmounts, withGuesses } from '../recipes/enrich/guessAmounts.ts';
import {
  estimateMissing,
  missingEstimates,
  patchedFields,
  withoutOtherLanguageTags,
  withoutPlaceholderCalories,
} from '../recipes/enrich/missingEstimates.ts';
import { appliancesForRecipe } from '../recipes/enrich/recipeAppliances.ts';
import { normalizeStoredNutrition } from '../recipes/nutrition.ts';
import { petsNamedInTreat } from '../recipes/petTreats.ts';
import { piecesOf } from '../recipes/pieces.ts';
import { estimateRecipeFields } from '../recipes/recipeEstimates.ts';
import { fitRecipeToLimits } from '../recipes/recipeLimits.ts';
import { normalizeRecipeTags } from '../recipes/tags.ts';
import { type BugReport, bugReport } from './bugReport.ts';

/** Left after the ladder for the picture and the missing details. */
const AFTER_LADDER_MS = 20_000;

export interface PreparedRecipe {
  title: string;
  ingredients: { name?: string }[];
  [column: string]: unknown;
}

/** What reading cost, added to as it is spent, so a read that fails halfway still counts. */
export interface Spend {
  usages: LlmUsageSnapshot[];
  scrapeCredits: number;
  pageReaderCostUsd: number;
}

export type LinkRead =
  | { ok: true; recipe: PreparedRecipe }
  /** The link opened, with no whole recipe in it. */
  | { ok: false; code: 'incomplete' }
  /** The same codes the cook gets (fetchErrorMessage.ts); `try_again` when it broke on our side. */
  | { ok: false; code: string; error: string; bug?: BugReport | null };

export type ReadLink = (url: string, spend: Spend, deadlineAt: number) => Promise<LinkRead>;

export const readLink: ReadLink = async (url, spend, deadlineAt) => {
  const platform = detectPlatform(url);
  try {
    const contentId = extractVideoIdForPlatform(url, platform);
    const onPageRead = (event: PageReadEvent) => {
      spend.pageReaderCostUsd += event.costUsd;
      return Promise.resolve();
    };
    spend.scrapeCredits += estimateScrapeCredits(platform, false);
    const meta = await fetchPlatformMeta(platform, url, contentId, onPageRead);
    const postId = meta.contentId ?? contentId;
    const readAs = meta.readAs ?? platform;
    const isPage = readAs === 'web';
    const thumbnail = resolveThumbnail(platform, postId, meta).catch(() => meta.thumbnailUrl ?? null);
    const ladder = await extractRecipeWithLadder({
      platform: readAs,
      sourceUrl: meta.readUrl ?? url,
      videoUrl: isPage ? undefined : meta.videoUrl,
      durationSeconds: isPage ? undefined : meta.durationSeconds,
      slideUrls: isPage ? undefined : meta.slideUrls,
      description: meta.description,
      captions: meta.captions,
      topComments: meta.topComments,
    }, { deadlineAt: deadlineAt - AFTER_LADDER_MS });
    spend.usages.push(...ladder.usages);

    const found = withoutOtherLanguageTags(withoutPlaceholderCalories(ladder.recipe));
    if (classifyLlmRecipe(found).status !== 'full') return { ok: false, code: 'incomplete' };

    const timeoutMs = Math.max(5_000, Math.min(15_000, deadlineAt - Date.now() - 3_000));
    // Extras: without them the recipe is still whole, and fill-recipe-estimates fills them once it is saved.
    const fields = missingEstimates(found);
    const [estimates, appliances] = await Promise.all([
      estimateMissing(found, fields, estimateRecipeFields, timeoutMs).catch(() => ({ patch: {}, usage: null })),
      appliancesForRecipe(found, spend.usages, { timeoutMs }).then((r) => r.appliances, () => null),
    ]);
    if (estimates.usage) spend.usages.push(estimates.usage);
    const servings = Math.max(1, Number((estimates.patch as { servings?: number }).servings ?? found.servings) || 1);
    const left = deadlineAt - Date.now() - 1_000;
    const guessed = left > 5_000 && blankAmountRows(found.ingredients).length > 0 && !petsNamedInTreat(found)
      ? await guessAmounts({ ...found, servings }, { timeoutMs: Math.min(15_000, left) }).catch(() => null)
      : null;
    if (guessed?.usage) spend.usages.push(guessed.usage);

    const filled: string[] = patchedFields(estimates.patch);
    const language = found.source_language?.trim().toLowerCase().split(/[-_]/)[0] ?? '';
    const recipe = fitRecipeToLimits({
      title: found.title,
      source_language: /^[a-z]{2}$/.test(language) ? language : 'en',
      original_url: canonicalOriginalUrl(platform, postId, url, meta.canonicalUrl),
      platform,
      image_url: await thumbnail,
      source_video_url: isPage ? meta.videoUrl ?? null : null,
      ai_label: meta.aiLabel ?? null,
      ingredients: guessed ? withGuesses(found.ingredients, guessed.guesses) : found.ingredients,
      instructions: found.instructions,
      servings,
      pieces: piecesOf(found),
      calories: normalizeStoredCalories(found.calories ?? null, servings),
      nutrition: normalizeStoredNutrition(found, servings),
      estimated_time_minutes: found.estimated_time_minutes ?? null,
      cost_estimate: found.cost_estimate ?? null,
      effort_level: found.effort_level ?? null,
      extraction_status: 'full',
      extraction_source: ladder.source,
      calories_reasoning: found.calories_reasoning?.trim() || null,
      time_reasoning: found.time_reasoning?.trim() || null,
      tags: normalizeRecipeTags(found.tags),
      missing_fields: classifyLlmRecipe(found).missingFields.filter((field) => !filled.includes(field)),
      appliances,
      ...estimates.patch,
    });
    return { ok: true, recipe: recipe as unknown as PreparedRecipe };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    return { ok: false, code: err instanceof FetchError ? fetchErrorInfo(err, platform).code : 'try_again', error, bug: bugReport(err, platform) };
  }
};
