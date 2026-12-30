import i18n from '@/i18n/config';
import { getOrCreateExtractionRequestId } from '@/lib/extractionRequestId';
import { getInstallId } from '@/lib/installId';
import { importStreamFetch } from '@/lib/supabase/importStreamFetch';
import {
  extractRecipe as extractRecipeShared,
  extractRecipeFromImage as extractRecipeFromImageShared,
  extractRecipeFromPdf as extractRecipeFromPdfShared,
  type ExtractionRequestContext,
  type ExtractOptions,
  type ExtractResult,
} from '@shared/lib/supabase/extractRecipe';

export {
  extractionOutcomeIsUncertain,
  NO_RESPONSE_CODE,
  type ExtractedRecipe,
  type ExtractResult,
  type ExtractStatus,
  type ImportProgress,
} from '@shared/lib/supabase/extractRecipe';

/** The mobile app's request ids (device storage), its language, and the install id that meters guests. */
export const mobileExtractionContext: ExtractionRequestContext = {
  getOrCreateRequestId: (key) => getOrCreateExtractionRequestId(key),
  getAppLanguage: () => i18n.language,
  getGuestInstallId: () => getInstallId(),
  streamFetch: importStreamFetch,
};

/**
 * Sends a social URL to the `extract-recipe` Edge Function and returns the
 * structured result. Does not persist — the caller decides where to save
 * (local guest store or Supabase) per ADR 002. The call itself is shared with the web app
 * (shared/lib/supabase/extractRecipe.ts).
 */
export function extractRecipe(url: string, opts?: ExtractOptions): Promise<ExtractResult> {
  return extractRecipeShared(mobileExtractionContext, url, opts);
}

/**
 * Sends a recipe photo (base64) to `extract-recipe`. Same credits as a URL Snap.
 */
export function extractRecipeFromImage(
  imageBase64: string,
  mimeType = 'image/jpeg',
  opts?: ExtractOptions,
): Promise<ExtractResult> {
  return extractRecipeFromImageShared(mobileExtractionContext, imageBase64, mimeType, opts);
}

/** Sends a recipe PDF (base64) to `extract-recipe` (PIN-72). One credit, like a photo. */
export function extractRecipeFromPdf(
  pdfBase64: string,
  opts?: Pick<ExtractOptions, 'onProgress' | 'waitForTranslation'>,
): Promise<ExtractResult> {
  return extractRecipeFromPdfShared(mobileExtractionContext, pdfBase64, opts);
}
