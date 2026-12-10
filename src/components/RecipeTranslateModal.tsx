import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { Pressable } from '@/components/ui/Pressable';

import { SheetModal } from '@/components/SheetModal';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { localizeIngredientUnits } from '@shared/lib/culinaryUnits';
import {
  RECIPE_LANGUAGES,
  RecipeLanguageCode,
} from '@shared/lib/recipeLanguages';
import { serverErrorText, TRANSLATE_ERROR_KEYS } from '@shared/lib/serverErrors';
import {
  translateRecipe,
  TranslatedRecipePayload,
} from '@shared/lib/supabase/translateRecipe';
import { Ingredient, Instruction, RecipeTranslationContent } from '@shared/types/recipe';

interface RecipeTranslateModalProps {
  visible: boolean;
  title: string;
  ingredients: Ingredient[];
  instructions: Instruction[];
  activeLanguage: RecipeLanguageCode | null;
  /** Optional cache lookup before calling Gemini. */
  getCachedTranslation?: (
    language: RecipeLanguageCode,
  ) => Promise<RecipeTranslationContent | null> | RecipeTranslationContent | null;
  onClose: () => void;
  /** Saves the picked translation while the sheet is open; if it throws, the sheet says so and stays. */
  onSave?: (result: TranslatedRecipePayload, language: RecipeLanguageCode) => Promise<void>;
  /** Puts the saved translation on screen, once the sheet has gone (iOS stall, PIN-207). */
  onApply: (result: TranslatedRecipePayload, language: RecipeLanguageCode) => void;
  /** Goes back to the recipe's own language, once the sheet has gone. */
  onShowOriginal: () => void;
}

/**
 * Sheet for translating recipe content into one of the supported languages.
 * Always translates from the provided source (canonical) content.
 */
export function RecipeTranslateModal({
  visible,
  title,
  ingredients,
  instructions,
  activeLanguage,
  getCachedTranslation,
  onClose,
  onSave,
  onApply,
  onShowOriginal,
}: RecipeTranslateModalProps) {
  const { t } = useTranslation();
  const { language: appLanguage } = useLanguagePreference();
  const { colors } = useThemePreference();
  const { chevronForward } = useRtl();
  const [loadingLanguage, setLoadingLanguage] = useState<RecipeLanguageCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sheetGone = useAfterSheetDismiss();

  function handleClose() {
    if (loadingLanguage) return;
    setError(null);
    onClose();
  }

  async function saveAndClose(recipe: TranslatedRecipePayload, language: RecipeLanguageCode) {
    await onSave?.(recipe, language);
    setError(null);
    sheetGone.run(() => onApply(recipe, language));
    onClose();
  }

  async function handleSelectLanguage(language: RecipeLanguageCode) {
    if (loadingLanguage) return;
    if (activeLanguage === language) {
      onClose();
      return;
    }

    setLoadingLanguage(language);
    setError(null);

    try {
      const cached = (await getCachedTranslation?.(language)) ?? null;
      if (cached) {
        await saveAndClose({ ...cached, ingredients: localizeIngredientUnits(cached.ingredients, language) }, language);
        return;
      }

      const result = await translateRecipe(language, {
        title,
        ingredients,
        instructions,
      });

      if (result.status === 'failed' || !result.recipe) {
        const message = serverErrorText(result, t, appLanguage, 'serverErrors.translateFailed', TRANSLATE_ERROR_KEYS);
        setError(message);
        announce(message);
        return;
      }

      await saveAndClose(result.recipe, language);
    } catch {
      setError(t('recipe.translationSaveFailed'));
      announce(t('recipe.translationSaveFailed'));
    } finally {
      setLoadingLanguage(null);
    }
  }

  function handleShowOriginal() {
    if (loadingLanguage) return;
    sheetGone.run(onShowOriginal);
    setError(null);
    onClose();
  }

  return (
    <SheetModal
      trackId="recipe_translate.sheet"
      visible={visible}
      onClose={handleClose}
      onDismiss={sheetGone.onDismiss}
      title={t('recipe.translateTitle')}
      maxWidth={480}
    >
      <Text className="mb-3 px-5 text-sm leading-5" style={{ color: colors.textSecondary }}>
        {t('recipe.translateHint')}
      </Text>

      {error ? (
        <Text
          className="mb-3 px-5 text-sm"
          style={{ color: colors.danger }}
        >
          {error}
        </Text>
      ) : null}

      <ScrollView className="flex-1 px-5" contentContainerStyle={{ paddingBottom: 32 }}>
        {activeLanguage != null && (
          <Pressable trackId="recipe_translate.show_original"
            onPress={handleShowOriginal}
            disabled={Boolean(loadingLanguage)}
            accessibilityRole="button"
            accessibilityState={{ disabled: Boolean(loadingLanguage) }}
            className="mb-3 flex-row items-center justify-between rounded-2xl border px-4 py-3.5 active:opacity-80"
            style={{ borderColor: colors.border, backgroundColor: colors.surface }}
          >
            <View className="flex-1" style={{ paddingEnd: 12 }}>
              <Text className="text-base font-semibold" style={{ color: colors.text }}>
                {t('recipe.originalLanguage')}
              </Text>
              <Text className="mt-0.5 text-xs" style={{ color: colors.textSecondary }}>
                {t('recipe.originalLanguageHint')}
              </Text>
            </View>
            <Ionicons name="arrow-undo-outline" size={18} color={colors.primary} />
          </Pressable>
        )}

        {RECIPE_LANGUAGES.map((lang) => {
          const selected = activeLanguage === lang.code;
          const loading = loadingLanguage === lang.code;
          return (
            <Pressable trackId={`recipe_translate.language.${lang.code}`}
              key={lang.code}
              onPress={() => void handleSelectLanguage(lang.code)}
              disabled={Boolean(loadingLanguage)}
              accessibilityRole="radio"
              accessibilityState={{
                checked: selected,
                disabled: Boolean(loadingLanguage),
                busy: loading,
              }}
              className="mb-2.5 flex-row items-center justify-between rounded-2xl border px-4 py-3.5 active:opacity-80"
              style={{
                backgroundColor: selected ? colors.primarySoft : colors.surface,
                borderColor: selected ? colors.primary : colors.border,
              }}
            >
              <View className="flex-1" style={{ paddingEnd: 12 }}>
                <Text className="text-base font-semibold" style={{ color: colors.text }}>
                  {lang.nativeLabel}
                </Text>
                {t(`languages.${lang.code}`) !== lang.nativeLabel ? (
                  <Text className="mt-0.5 text-xs" style={{ color: colors.textSecondary }}>
                    {t(`languages.${lang.code}`)}
                  </Text>
                ) : null}
              </View>
              {loading ? (
                <ActivityIndicator color={colors.primary} />
              ) : selected ? (
                <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
              ) : (
                <Ionicons name={chevronForward} size={18} color={colors.textSecondary} />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </SheetModal>
  );
}
