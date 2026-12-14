import { describe, expect, it } from 'vitest';

import { aiLabelPlatform } from './aiLabel';
import { recipeCardToExtracted, recipeCardToListRecipe } from './recipeCardMap';
import { sanitizeStoredRecipe } from './storedRecipe';
import type { RecipeCard } from '../types/recipeCard';

describe('the "Made with AI" label (PIN-227)', () => {
  it('names the platform that labelled the post', () => {
    expect(aiLabelPlatform({ ai_label: 'tiktok' })).toBe('TikTok');
    expect(aiLabelPlatform({ ai_label: 'youtube' })).toBe('YouTube');
    expect(aiLabelPlatform({ ai_label: 'instagram' })).toBe('Instagram');
  });

  it('is nothing without a label, or with one this version does not know', () => {
    expect(aiLabelPlatform({})).toBeNull();
    expect(aiLabelPlatform({ ai_label: null })).toBeNull();
    expect(aiLabelPlatform({ ai_label: 'facebook' as never })).toBeNull();
    expect(aiLabelPlatform({ ai_label: 'constructor' as never })).toBeNull();
  });

  it('comes with a Hub card, on its page and into the Library', () => {
    const card = { id: 'c1', title: 'Soup', servings: 2, ai_label: 'tiktok' } as RecipeCard;
    expect(recipeCardToExtracted(card).ai_label).toBe('tiktok');
    expect(recipeCardToListRecipe(card).ai_label).toBe('tiktok');
  });

  it('survives the phone storage of a guest and a backup file', () => {
    const stored = {
      id: 'r1',
      title: 'Soup',
      servings: 2,
      extraction_status: 'full',
      ingredients: [{ name: 'leek', quantity: 1, unit: '' }],
      instructions: [{ step: 1, text: 'Boil.' }],
    };
    expect(sanitizeStoredRecipe({ ...stored, ai_label: 'instagram' })?.ai_label).toBe('instagram');
    expect(sanitizeStoredRecipe({ ...stored, ai_label: '<b>' })).not.toHaveProperty('ai_label');
  });
});
