import type { AiLabel, Recipe } from '../types/recipe';

const PLATFORM_NAMES: Record<AiLabel, string> = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' };

/** A stored or posted value as an AI label, or null. */
export function readAiLabel(value: unknown): AiLabel | null {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PLATFORM_NAMES, value) ? (value as AiLabel) : null;
}

/**
 * The name of the platform that labels the recipe's original post as made with AI (PIN-227), for the "Made with AI"
 * tag and its explanation. Null when no label was found: then the apps show nothing, because an unlabelled post can
 * still be AI.
 */
export function aiLabelPlatform(recipe: Pick<Recipe, 'ai_label'>): string | null {
  const label = readAiLabel(recipe.ai_label);
  return label ? PLATFORM_NAMES[label] : null;
}
