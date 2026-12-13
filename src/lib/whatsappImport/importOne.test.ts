import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ChatExport, RecipeCandidate } from '@shared/lib/whatsappImport';

import { createWhatsAppImportOne } from './importOne';

const mocks = vi.hoisted(() => ({ extractRecipe: vi.fn(), applyKitchen: vi.fn(), save: vi.fn() }));

vi.mock('@/lib/analytics', () => ({ captureRecipeExtracted: vi.fn() }));
vi.mock('@/lib/autoSaveRecipe', () => ({ saveImportedRecipe: mocks.save }));
vi.mock('@/lib/extractionRequestId', () => ({ clearExtractionRequestId: vi.fn() }));
vi.mock('@/lib/pickCompressedImage', () => ({ fileUriToBase64: vi.fn() }));
vi.mock('@/lib/supabase/extractRecipe', () => ({ mobileExtractionContext: { getOrCreateRequestId: async () => 'req' } }));
vi.mock('@/lib/whatsappImport/chatFile', () => ({ cachedChatPhotoUri: vi.fn() }));
vi.mock('@shared/lib/supabase/extractRecipe', () => ({
  extractRecipe: mocks.extractRecipe,
  extractRecipeFromImage: vi.fn(),
  extractRecipeFromText: vi.fn(),
  extractionOutcomeIsUncertain: () => false,
}));
vi.mock('@shared/lib/supabase/kitchenAutoApply', () => ({ applyKitchenOnExtract: mocks.applyKitchen }));

const recipe = {
  title: 'Shakshuka',
  servings: 2,
  platform: 'tiktok',
  ingredients: [{ name: 'eggs', quantity: 4, unit: '' }],
  instructions: [{ step: 1, text: 'Cook.' }],
};
const adapted = { ...recipe, ingredients: [{ name: 'tofu', quantity: 1, unit: 'block' }] };
const link = { id: '1', kind: 'link', url: 'https://www.tiktok.com/@cook/video/1' } as RecipeCandidate;
const translations = { add: vi.fn() };
const importOne = createWhatsAppImportOne({ chat: {} as ChatExport, userId: 'u1', language: 'he', translations });

describe('createWhatsAppImportOne (PIN-218)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.extractRecipe.mockResolvedValue({ status: 'full', platform: 'tiktok', recipe });
    mocks.applyKitchen.mockImplementation(async (_user: string, one: unknown) => ({ recipe: one, failed: false }));
    mocks.save.mockImplementation(async (one: object) => ({ ...one, id: 'r-1' }));
  });

  it('asks for the kitchen version in the app language, and watches for the saved row', async () => {
    mocks.applyKitchen.mockResolvedValue({ recipe: adapted, failed: false });
    await expect(importOne(link)).resolves.toEqual({ status: 'saved', recipeId: 'r-1' });
    expect(mocks.applyKitchen).toHaveBeenCalledWith('u1', recipe, { translateTo: 'he' });
    expect(translations.add).toHaveBeenCalledWith({ ...adapted, id: 'r-1' });
  });

  it("doesn't wait for a Hub recipe saved as it is", async () => {
    mocks.extractRecipe.mockResolvedValue({ status: 'full', platform: 'tiktok', from_hub: true, recipe });
    await importOne(link);
    expect(translations.add).not.toHaveBeenCalled();
  });

  it('watches nothing when the save fails', async () => {
    mocks.save.mockRejectedValue(new Error('offline'));
    await expect(importOne(link)).resolves.toEqual({ status: 'failed', code: 'save_failed' });
    expect(translations.add).not.toHaveBeenCalled();
  });
});
