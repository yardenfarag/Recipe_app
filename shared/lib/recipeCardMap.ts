import type { ExtractedRecipe } from '../types/recipe';
import type { RecipeCard } from '../types/recipeCard';
import type { Platform, Recipe } from '../types/recipe';

export function recipeCardToExtracted(card: RecipeCard): ExtractedRecipe {
  return {
    title: card.title,
    original_url: card.original_url,
    platform: card.platform,
    image_url: card.image_url ?? undefined,
    image_generated: Boolean(card.image_url && card.image_generated),
    source_video_url: card.source_video_url ?? undefined,
    ai_label: card.ai_label ?? null,
    ingredients: card.ingredients ?? [],
    instructions: card.instructions ?? [],
    servings: card.servings >= 1 ? card.servings : 1,
    pieces: card.pieces ?? null,
    calories: card.calories ?? undefined,
    nutrition: card.nutrition ?? null,
    estimated_time_minutes: card.estimated_time_minutes ?? undefined,
    cost_estimate: card.cost_estimate ?? undefined,
    effort_level: card.effort_level ?? undefined,
    extraction_status: card.extraction_status,
    extraction_source: card.extraction_source ?? undefined,
    tags: card.tags ?? [],
    source_language: card.source_language ?? 'en',
    appliances: card.appliances ?? null,
    check_notes: card.check_notes ?? null,
    ...(card.treat_for?.length ? { treat_for: card.treat_for } : {}),
  };
}

export function recipeCardToListRecipe(card: RecipeCard): Recipe {
  return {
    id: card.id,
    title: card.title,
    original_url: card.original_url,
    platform: card.platform as Platform,
    image_url: card.image_url ?? undefined,
    image_generated: Boolean(card.image_url && card.image_generated),
    source_video_url: card.source_video_url ?? undefined,
    ai_label: card.ai_label ?? null,
    ingredients: card.ingredients ?? [],
    instructions: card.instructions ?? [],
    servings: card.servings >= 1 ? card.servings : 1,
    pieces: card.pieces ?? null,
    calories: card.calories ?? undefined,
    nutrition: card.nutrition ?? null,
    estimated_time_minutes: card.estimated_time_minutes ?? undefined,
    cost_estimate: card.cost_estimate ?? undefined,
    effort_level: card.effort_level ?? undefined,
    extraction_status: card.extraction_status,
    extraction_source: card.extraction_source ?? undefined,
    tags: card.tags ?? [],
    source_language: card.source_language ?? 'en',
    appliances: card.appliances ?? null,
    check_notes: card.check_notes ?? null,
    ...(card.treat_for?.length ? { treat_for: card.treat_for } : {}),
    created_at: card.created_at,
    ...(card.display_title ? { display_title: card.display_title } : {}),
  };
}
