/**
 * The recipe in the cook's app language, made before extract-recipe answers (PIN-252), so the app's one wait ends with a
 * recipe the cook can read. It used to be made twice: here in the background, and again by the app on a second loading
 * screen.
 *
 * Only when the app asks (`wait_for_translation`): it then holds its wait open for it. The translation runs next to the
 * import's last checks, on the model for a cook who waits. It is kept for the cook's copy before the answer goes out
 * (`remember_recipe_translations`), so the recipe the app saves next is translated from its first read, and the answer
 * carries it too, for a recipe that isn't saved. The step after the answer (recipeTranslationsOnSave.ts) is handed it
 * and doesn't make it again.
 *
 * It never fails an import: a translation that fails or runs out of time is reported as that, and the recipe goes out
 * as written.
 */
import type { Db } from '../../core/supabaseAdmin.ts';
import { logUsageEvent } from '../../core/usageLog.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import { usualIngredientNames } from '../ingredientBank.ts';
import { type TranslatedRecipe, translateRecipeWithLlm, type TranslateRecipeInput, TRANSLATION_VERSION } from '../translateRecipe.ts';
import {
  type AppLanguage,
  sourceLanguageOf,
  type StoredRecipeText,
  type TranslationContent,
  translateOrKeep,
  translationSourceFrom,
} from '../translationTargets.ts';
import { supabaseTranslationsOnSaveDeps } from './recipeTranslationsOnSave.ts';

/**
 * The most a cook waits for the translation: what translate-recipe gives the same call (translateRecipe.ts), so a long
 * recipe that got its translation on the app's second screen still gets it here.
 */
export const IMPORT_TRANSLATION_WAIT_MS = 45_000;
/** With less than this left before the import must answer, the translation isn't started. */
export const MIN_IMPORT_TRANSLATION_MS = 8_000;

export type ImportTranslationFailure = 'translation_timeout' | 'translation_failed';

export type ImportTranslation =
  | { status: 'ok'; language: AppLanguage; content: TranslationContent }
  | { status: 'failed'; language: AppLanguage; code: ImportTranslationFailure };

/** Who the import is for, and whether their app waits for the recipe in its language. */
export type WaitingCook = { userId: string | null; appLanguage: AppLanguage | null; waits: boolean };

/**
 * The translation this import owes before it answers, or null: the app didn't ask, nobody is signed in (a guest's
 * recipe is saved on the device), there is nothing to translate, or the recipe is written in the app's language.
 */
export function importTranslationTarget(
  recipe: StoredRecipeText,
  cook: WaitingCook,
): { from: string; to: AppLanguage } | null {
  if (!cook.waits || !cook.userId || !cook.appLanguage) return null;
  const source = translationSourceFrom(recipe);
  if (!source) return null;
  const from = sourceLanguageOf(recipe, source);
  return from === cook.appLanguage ? null : { from, to: cook.appLanguage };
}

export type ImportTranslationDeps = {
  translate: (input: TranslateRecipeInput, timeoutMs: number) => Promise<TranslatedRecipe>;
  /** Keeps it for the cook's copy, saved next or saved already. */
  remember: (language: AppLanguage, content: TranslationContent) => Promise<unknown>;
  /** One row per translation, like translate-recipe's. */
  log: (row: { status: 'ok' | 'error'; usage: LlmUsageSnapshot | null; durationMs: number; error?: string; timedOut?: boolean }) => Promise<unknown>;
};

/**
 * Translates `recipe` into `language` within `msLeft`. Never throws. A translation that couldn't be kept for the cook's
 * copy is still handed back: the answer carries it.
 */
export async function translateForImport(
  recipe: StoredRecipeText,
  language: AppLanguage,
  msLeft: number,
  deps: ImportTranslationDeps,
): Promise<ImportTranslation> {
  const source = translationSourceFrom(recipe);
  if (!source) return { status: 'failed', language, code: 'translation_failed' };
  if (msLeft < MIN_IMPORT_TRANSLATION_MS) return { status: 'failed', language, code: 'translation_timeout' };
  const timeoutMs = Math.min(IMPORT_TRANSLATION_WAIT_MS, msLeft);
  const started = Date.now();
  /** False when the text was already in the language and came back as it is, with no model call to log. */
  let called = false;
  try {
    const translated = await translateOrKeep(source, language, (input) => {
      called = true;
      return deps.translate(input, timeoutMs);
    });
    const content: TranslationContent = {
      title: translated.title,
      ingredients: translated.ingredients,
      instructions: translated.instructions,
    };
    await Promise.all([
      deps.remember(language, content).catch((error) =>
        console.error('[import-translation] could not keep the translation', error)
      ),
      called
        ? deps.log({ status: 'ok', usage: translated.usage ?? null, durationMs: Date.now() - started }).catch(() => {})
        : null,
    ]);
    return { status: 'ok', language, content };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const timedOut = /timedOut=true/i.test(message);
    console.warn('[import-translation] failed', { language, timedOut, error: message.slice(0, 200) });
    await deps.log({ status: 'error', usage: null, durationMs: Date.now() - started, error: message, timedOut }).catch(() => {});
    return { status: 'failed', language, code: timedOut ? 'translation_timeout' : 'translation_failed' };
  }
}

/** The Supabase side. `startedAt`: when the import's request came in. */
export function supabaseImportTranslationDeps(
  admin: Db,
  recipe: StoredRecipeText,
  { userId, requestId, startedAt }: { userId: string; requestId: string; startedAt: number },
): ImportTranslationDeps {
  let targetLanguage: string | null = null;
  let usualNamesUsed = 0;
  return {
    translate: async (input, timeoutMs) => {
      targetLanguage = input.targetLanguage;
      const usualNames = await usualIngredientNames(admin, input);
      usualNamesUsed = usualNames.size;
      return translateRecipeWithLlm(input, { kind: 'translate', usualNames, timeouts: { timeoutMs } });
    },
    remember: (language, content) =>
      supabaseTranslationsOnSaveDeps(admin, recipe, userId, startedAt).remember({ [language]: content }),
    // The same action as the translation the app used to ask for, so cost reports keep adding up.
    log: ({ status, usage, durationMs, error, timedOut }) =>
      logUsageEvent(admin, {
        userId,
        action: 'translate',
        status,
        usages: usage ? [usage] : [],
        tokensCharged: 0,
        durationMs,
        errorMessage: error ? error.slice(0, 500) : null,
        metadata: {
          targetLanguage,
          in_import: true,
          request_id: requestId,
          ...(status === 'ok' ? { usual_names: usualNamesUsed } : { timedOut: timedOut === true }),
        },
      }),
  };
}

/** What the answer says about the translation: the recipe's text in the app's language, or that there is none. */
export function importTranslationAnswer(translation: ImportTranslation): Record<string, unknown> {
  return translation.status === 'ok'
    ? {
      status: 'ok',
      language: translation.language,
      translation_version: TRANSLATION_VERSION,
      recipe: translation.content,
    }
    : { status: 'failed', language: translation.language, code: translation.code };
}
