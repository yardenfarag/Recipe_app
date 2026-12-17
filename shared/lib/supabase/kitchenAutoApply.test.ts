import { beforeEach, expect, it, vi } from 'vitest';

import { EMPTY_KITCHEN_PROFILE } from '../kitchenProfile';
import type { ExtractedRecipe } from '../../types/recipe';

const mocks = vi.hoisted(() => ({ fetchCloudKitchenProfile: vi.fn(), transformRecipe: vi.fn() }));
vi.mock('./kitchen', () => ({ fetchCloudKitchenProfile: mocks.fetchCloudKitchenProfile }));
vi.mock('./transformRecipe', () => ({ transformRecipe: mocks.transformRecipe }));

import { applyKitchenOnExtract } from './kitchenAutoApply';

const recipe = { title: 'Liver bites', servings: 10, ingredients: [{ name: 'chicken liver', quantity: 200, unit: 'g' }], instructions: [], extraction_status: 'full' } as ExtractedRecipe;

beforeEach(() => {
  mocks.fetchCloudKitchenProfile.mockReset().mockResolvedValue({ ...EMPTY_KITCHEN_PROFILE, diets: ['vegan'], autoApplyOnExtract: true });
  mocks.transformRecipe.mockReset().mockResolvedValue({ status: 'ok', recipe: { ...recipe, title: 'Tofu bites', summary: 'Vegan' } });
});

it('adapts a Snap to a kitchen that asked for it', async () => {
  expect((await applyKitchenOnExtract('me', recipe)).recipe.kitchen_adapted_summary).toBe('Vegan');
});

it('leaves a treat for a pet as it came (PIN-243)', async () => {
  const treat: ExtractedRecipe = { ...recipe, treat_for: ['dog'] };
  expect(await applyKitchenOnExtract('me', treat)).toEqual({ recipe: treat, failed: false });
  expect(mocks.transformRecipe).not.toHaveBeenCalled();
});
