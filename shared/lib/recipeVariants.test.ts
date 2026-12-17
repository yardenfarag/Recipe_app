import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en';
import { sanitizeKitchenProfile } from './kitchenProfile';
import { PET_VARIANTS, RECIPE_VARIANTS, petOfVariant } from './recipeVariants';

const ALL = [...RECIPE_VARIANTS, ...PET_VARIANTS];

function serverVariantKeys(): string[] {
  const src = readFileSync(
    join(__dirname, '../../supabase/functions/_shared/recipes/recipeVariant.ts'),
    'utf8',
  );
  const block = src.match(/const VARIANT_INSTRUCTIONS[^{]*\{([\s\S]*?)\n\};/);
  if (!block) throw new Error('VARIANT_INSTRUCTIONS not found');
  return [...block[1].matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]);
}

describe('recipe variants', () => {
  it('offers the same variants the Edge Function has instructions for', () => {
    expect(ALL.map((v) => v.key).sort()).toEqual(serverVariantKeys().sort());
  });

  it('includes keto, mediterranean, paleo and pescatarian', () => {
    const keys = RECIPE_VARIANTS.map((v) => v.key);
    expect(keys).toEqual(expect.arrayContaining(['keto', 'mediterranean', 'paleo', 'pescatarian']));
  });

  it('includes halal and kosher (PIN-180)', () => {
    const keys = RECIPE_VARIANTS.map((v) => v.key);
    expect(keys).toEqual(expect.arrayContaining(['halal', 'kosher']));
  });

  it('keeps the pet remixes out of the diets (PIN-241)', () => {
    expect(RECIPE_VARIANTS.map((v) => v.key as string)).not.toEqual(expect.arrayContaining(['dog_friendly']));
    expect(sanitizeKitchenProfile({ diets: ['dog_friendly', 'cat_friendly', 'vegan'] }).diets).toEqual(['vegan']);
    expect(petOfVariant('dog_friendly')).toBe('dog');
    expect(petOfVariant('vegan')).toBeNull();
  });

  it('has an English label and description for every variant', () => {
    const variants = en.recipe.variants as Record<string, { label: string; description: string }>;
    for (const { key } of ALL) {
      expect(variants[key]?.label, key).toBeTruthy();
      expect(variants[key]?.description, key).toBeTruthy();
    }
  });
});
