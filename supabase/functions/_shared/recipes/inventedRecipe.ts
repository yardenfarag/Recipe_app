/**
 * The recipe invent-recipe answers with, built from the model's recipe. Moved here unchanged from
 * invent-recipe/index.ts (PIN-34).
 */
import type { RecipeClassifyStatus } from '../extraction/classifyRecipe.ts';
import type { Platform } from '../extraction/platform.ts';
import type { AiLabel } from '../extraction/platformMeta.ts';
import type { LlmRecipe } from '../extraction/recipeExtraction.ts';
import { normalizeStoredCalories } from './calories.ts';
import type { RecipeAppliance } from './enrich/appliances.ts';
import { normalizeStoredNutrition } from './nutrition.ts';
import { piecesOf } from './pieces.ts';
import { fitRecipeToLimits } from './recipeLimits.ts';
import { normalizeRecipeTags } from './tags.ts';

export function inventedRecipe(
  llmRecipe: LlmRecipe,
  opts: {
    language: string;
    originalUrl: string | null;
    platform: Platform;
    imageUrl: string | null;
    sourceVideoUrl: string | null;
    /** The platform labels the post as made with AI (PIN-227). */
    aiLabel: AiLabel | null;
    status: RecipeClassifyStatus;
    missingFields: string[];
    appliances: RecipeAppliance[] | null;
  },
) {
  const { language, originalUrl, platform, imageUrl, sourceVideoUrl, aiLabel, status, missingFields, appliances } = opts;
  return fitRecipeToLimits({
    title: llmRecipe.title,
    source_language: normalizeLanguageCode(llmRecipe.source_language) || language,
    original_url: originalUrl,
    platform,
    image_url: imageUrl,
    source_video_url: sourceVideoUrl,
    ai_label: aiLabel,
    ingredients: llmRecipe.ingredients,
    instructions: llmRecipe.instructions,
    servings: llmRecipe.servings > 0 ? llmRecipe.servings : 1,
    pieces: piecesOf(llmRecipe),
    calories: normalizeStoredCalories(
      llmRecipe.calories ?? null,
      llmRecipe.servings > 0 ? llmRecipe.servings : 1,
    ),
    nutrition: normalizeStoredNutrition(llmRecipe, llmRecipe.servings > 0 ? llmRecipe.servings : 1),
    estimated_time_minutes: llmRecipe.estimated_time_minutes ?? null,
    cost_estimate: llmRecipe.cost_estimate ?? null,
    effort_level: llmRecipe.effort_level ?? null,
    extraction_status: status,
    extraction_source: 'invented' as const,
    calories_reasoning: llmRecipe.calories_reasoning?.trim() || null,
    time_reasoning: llmRecipe.time_reasoning?.trim() || null,
    tags: normalizeRecipeTags(llmRecipe.tags),
    missing_fields: missingFields,
    appliances,
  });
}

function normalizeLanguageCode(value: string | null | undefined): string {
  const normalized = value?.trim().toLowerCase().split(/[-_]/)[0];
  return normalized && /^[a-z]{2}$/.test(normalized) ? normalized : 'en';
}
