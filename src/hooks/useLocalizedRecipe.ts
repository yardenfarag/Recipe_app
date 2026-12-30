import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { ensureRecipeTranslation } from '@/lib/ensureRecipeTranslation';
import { recipeAmountsKey, recipeTextKey, withLiveAmounts } from '@shared/lib/localizedRecipeKey';
import {
  getGuestRecipeTranslation,
  upsertGuestRecipeTranslation,
} from '@/lib/guestRecipes';
import { cachedTranslationContent } from '@shared/lib/cachedTranslation';
import { isRecipeLanguageCode, type RecipeLanguageCode } from '@shared/lib/recipeLanguages';
import { resolveRecipeSourceLanguage } from '@shared/lib/recipeSourceLanguage';
import { serverErrorText, TRANSLATE_ERROR_KEYS } from '@shared/lib/serverErrors';
import {
  fetchRecipeTranslation,
  upsertRecipeTranslation,
} from '@shared/lib/supabase/recipeTranslations';
import type { ExtractedRecipe } from '@/lib/supabase/extractRecipe';
import type { Recipe, RecipeTranslationContent } from '@shared/types/recipe';

type LocalizedState = {
  display: RecipeTranslationContent;
  activeLanguage: RecipeLanguageCode | null;
  translating: boolean;
  error: string | null;
  /** The recipe and language this state is for (`recipeId:language`), whatever its text. */
  openedFor: string;
  /** Translating, and nothing has been shown for `openedFor` yet: the screen waits instead of showing the source. */
  firstTranslation: boolean;
};

type ShownText = Pick<Recipe, 'title' | 'servings' | 'ingredients' | 'instructions'>;

/** Translations kept on this phone with the saved copy of a recipe (src/lib/recipeCache.ts, PIN-198). */
export type KeptTranslations = {
  /** The kept translation of exactly this text, or null. */
  read: (shown: ShownText, language: string) => RecipeTranslationContent | null;
  keep: (shown: ShownText, language: string, content: RecipeTranslationContent) => void;
};

/** The kept translation into `language` as it is shown, or null when there is none or the recipe is in it already. */
function readKept(
  kept: KeptTranslations | undefined,
  recipe: ExtractedRecipe,
  language: string,
): RecipeTranslationContent | null {
  return kept ? cachedTranslationContent(recipe, language, kept.read(recipe, language)) : null;
}

/**
 * Resolves preferred-language overlay for a recipe (cache → translate → persist).
 * Canonical recipe fields stay untouched; callers persist overlays separately.
 *
 * With `kept`, a translation kept on this phone is shown at once, then checked against the server's quietly: no
 * "Translating recipe…", and no error when there is no connection.
 *
 * `leftUntranslated`: the Snap that opened this recipe couldn't translate it during its own wait, and said so
 * (PIN-252). It opens in its own words, with no second wait; a change to its text is translated as usual.
 */
export function useLocalizedRecipe(
  recipe: ExtractedRecipe | null | undefined,
  recipeId?: string,
  kept?: KeptTranslations,
  { leftUntranslated = false }: { leftUntranslated?: boolean } = {},
) {
  const { t } = useTranslation();
  const { language: preferredLanguage, ready } = useLanguagePreference();
  // Include ingredient/instruction content so swaps & remixes refresh overlays
  // (length alone misses same-count edits that change step text). Grams/spoons are left out:
  // a background recalculation fills them in after a hand edit, and resetting the translation
  // then would flash the source language (ADR 018). They are merged into the display below.
  const openedFor = `${recipeId ?? 'draft'}:${preferredLanguage}`;
  const recipeKey = recipe ? `${openedFor}:${recipeTextKey(recipe)}` : '';
  const amountsKey = recipeAmountsKey(recipe?.ingredients);
  const [state, setState] = useState<LocalizedState | null>(null);
  const runId = useRef(0);
  // Keep latest recipe for the effect without re-running on parent identity churn
  // (preview/detail often clone the recipe on every content echo).
  const recipeRef = useRef(recipe);
  recipeRef.current = recipe;

  const keptRef = useRef(kept);
  keptRef.current = kept;
  /** Still to be used: the first time this recipe would be translated, it is shown as it is instead. */
  const skipFirst = useRef(leftUntranslated);

  // Read while rendering, so a kept translation is there from the first frame.
  const keptDisplay = useMemo(
    () => (recipe && ready ? readKept(kept, recipe, preferredLanguage) : null),
    // recipeKey stands for the recipe's text and the language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recipeKey, ready, kept],
  );
  const keptDisplayRef = useRef(keptDisplay);
  keptDisplayRef.current = keptDisplay;

  const persistTranslation = useCallback(
    async (language: string, content: RecipeTranslationContent) => {
      if (!recipeId) return;
      if (recipeId.startsWith('guest-')) {
        await upsertGuestRecipeTranslation(recipeId, language, content);
      } else {
        await upsertRecipeTranslation(recipeId, language, content);
        if (recipeRef.current) keptRef.current?.keep(recipeRef.current, language, content);
      }
    },
    [recipeId],
  );

  const loadCached = useCallback(
    async (language: string): Promise<RecipeTranslationContent | null> => {
      const current = recipeRef.current;
      if (!recipeId) {
        return current?.translations?.[language] ?? null;
      }
      if (recipeId.startsWith('guest-')) {
        return getGuestRecipeTranslation(recipeId, language);
      }
      return fetchRecipeTranslation(recipeId, language);
    },
    [recipeId],
  );

  useEffect(() => {
    const current = recipeRef.current;
    if (!current || !ready) {
      setState(null);
      return;
    }

    const source = resolveRecipeSourceLanguage(current);
    const canonical: RecipeTranslationContent = {
      title: current.title,
      ingredients: current.ingredients,
      instructions: current.instructions,
    };

    if (preferredLanguage === source) {
      setState({
        display: canonical,
        activeLanguage: null,
        translating: false,
        error: null,
        openedFor,
        firstTranslation: false,
      });
      return;
    }

    if (skipFirst.current) {
      skipFirst.current = false;
      setState({
        display: canonical,
        activeLanguage: null,
        translating: false,
        error: null,
        openedFor,
        firstTranslation: false,
      });
      return;
    }

    const id = ++runId.current;
    const fromPhone = keptDisplayRef.current;
    if (fromPhone && isRecipeLanguageCode(preferredLanguage)) {
      const showKept = (display: RecipeTranslationContent) =>
        setState({
          display,
          activeLanguage: preferredLanguage,
          translating: false,
          error: null,
          openedFor,
          firstTranslation: false,
        });
      showKept(fromPhone);
      // The server's may be newer. Without an answer, the kept one stays.
      void loadCached(preferredLanguage)
        .then((latest) => {
          if (id !== runId.current || !latest) return;
          const content = cachedTranslationContent(current, preferredLanguage, latest);
          if (!content || JSON.stringify(content) === JSON.stringify(fromPhone)) return;
          keptRef.current?.keep(current, preferredLanguage, latest);
          showKept(content);
        })
        .catch(() => undefined);
      return;
    }

    // A swap or remix on a recipe already on screen translates again under the in-page notice; only opening it
    // (or switching language) waits with the screen's "Translating recipe…".
    setState((prev) => ({
      display: canonical,
      activeLanguage: null,
      translating: true,
      error: null,
      openedFor,
      firstTranslation: !prev || prev.openedFor !== openedFor || prev.firstTranslation,
    }));

    void (async () => {
      try {
        const cached = await loadCached(preferredLanguage);
        if (cached) keptRef.current?.keep(current, preferredLanguage, cached);
        const result = await ensureRecipeTranslation({
          recipe: {
            title: current.title,
            ingredients: current.ingredients,
            instructions: current.instructions,
            source_language: current.source_language,
          },
          targetLanguage: preferredLanguage,
          cached,
        });

        if (id !== runId.current) return;

        if (result.status === 'failed') {
          setState({
            display: canonical,
            activeLanguage: null,
            translating: false,
            error: serverErrorText(result, t, preferredLanguage, 'serverErrors.translateFailed', TRANSLATE_ERROR_KEYS),
            openedFor,
            firstTranslation: false,
          });
          return;
        }

        let persistenceError: string | null = null;
        if (result.status === 'ok' && !result.fromCache) {
          try {
            await persistTranslation(preferredLanguage, result.content);
          } catch {
            // The database's own message is English and says nothing a cook can act on.
            persistenceError = t('recipe.translationSaveFailed');
          }
        }

        const active =
          result.status === 'ok' && isRecipeLanguageCode(preferredLanguage)
            ? preferredLanguage
            : null;

        setState({
          display: result.content,
          activeLanguage: active,
          translating: false,
          error: persistenceError,
          openedFor,
          firstTranslation: false,
        });
      } catch {
        if (id !== runId.current) return;
        setState({
          display: canonical,
          activeLanguage: null,
          translating: false,
          error: t('serverErrors.translateFailed'),
          openedFor,
          firstTranslation: false,
        });
      }
    })();
    // openedFor is part of recipeKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipeKey, ready, preferredLanguage, loadCached, persistTranslation, t]);

  /** Shows a translation picked in the translate sheet. Save it first with `persistTranslation`. */
  const showManualTranslation = useCallback(
    (language: RecipeLanguageCode, content: RecipeTranslationContent) => {
      setState({
        display: content,
        activeLanguage: language,
        translating: false,
        error: null,
        openedFor,
        firstTranslation: false,
      });
    },
    [openedFor],
  );

  const showOriginal = useCallback(() => {
    const current = recipeRef.current;
    if (!current) return;
    setState({
      display: {
        title: current.title,
        ingredients: current.ingredients,
        instructions: current.instructions,
      },
      activeLanguage: null,
      translating: false,
      error: null,
      openedFor,
      firstTranslation: false,
    });
  }, [openedFor]);

  // Worked out while rendering, so the source text doesn't show for the frame before the effect above starts.
  const waitingForTranslation =
    recipe != null &&
    ready &&
    resolveRecipeSourceLanguage(recipe) !== preferredLanguage &&
    !keptDisplay &&
    !skipFirst.current &&
    (state == null || state.openedFor !== openedFor || state.firstTranslation);

  // Memoised: RecipeView re-syncs whenever this object changes identity.
  const shown = state?.openedFor === openedFor ? state : null;
  const display = shown?.display ?? keptDisplay ?? state?.display;
  const displayContent = useMemo(
    () =>
      display
        ? { ...display, ingredients: withLiveAmounts(display.ingredients, recipeRef.current?.ingredients) }
        : null,
    // amountsKey stands for recipeRef.current's grams/spoons.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [display, amountsKey],
  );

  return {
    preferredLanguage,
    displayContent,
    activeLanguage:
      shown || !keptDisplay
        ? (state?.activeLanguage ?? null)
        : isRecipeLanguageCode(preferredLanguage)
          ? preferredLanguage
          : null,
    translating: state?.translating ?? false,
    /** Opening a recipe written in another language: show "Translating recipe…" instead of the recipe. */
    waitingForTranslation,
    translationError: state?.error ?? null,
    showManualTranslation,
    showOriginal,
    persistTranslation,
    loadCached,
  };
}
