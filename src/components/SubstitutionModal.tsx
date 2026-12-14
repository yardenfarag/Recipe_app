import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { Pressable } from '@/components/ui/Pressable';

import { SheetModal } from '@/components/SheetModal';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useMeasurementPreference } from '@/hooks/useMeasurementPreference';
import { useUnitSystemPreference } from '@/hooks/useUnitSystemPreference';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { resolveCulinaryLanguage } from '@shared/lib/culinaryUnits';
import { scaleIngredient } from '@shared/lib/ingredientAmounts';
import { displayIngredientAmount } from '@shared/lib/displayIngredientAmount';
import {
  mergeRewrittenInstructions,
  patchInstructionsForSubstitution,
} from '@shared/lib/patchInstructionsForSubstitution';
import { RecipeLanguageCode } from '@shared/lib/recipeLanguages';
import { serverErrorText, SWAP_ERROR_KEYS } from '@shared/lib/serverErrors';
import {
  SubstitutionAlternative,
  rewriteInstructionsForSubstitution,
  suggestSubstitution,
} from '@shared/lib/supabase/suggestSubstitution';
import { Ingredient, Instruction } from '@shared/types/recipe';

interface SubstitutionModalProps {
  visible: boolean;
  ingredient: Ingredient | null;
  recipeTitle: string;
  otherIngredients: string[];
  instructions: Instruction[];
  /** The servings on screen over the recipe's own: `ingredient` is scaled, the steps aren't. */
  scale?: number;
  /** Active translation language — biases swaps to that locale's supermarket. */
  language?: RecipeLanguageCode | null;
  onClose: () => void;
  onApply: (alternative: SubstitutionAlternative, instructions: Instruction[]) => void;
}

/**
 * Shown when the user taps "Swap" on an ingredient. Fetches AI alternatives
 * and lets the user apply one (caller writes ingredients + instructions back).
 */
export function SubstitutionModal({
  visible,
  ingredient,
  recipeTitle,
  otherIngredients,
  instructions,
  scale = 1,
  language = null,
  onClose,
  onApply,
}: SubstitutionModalProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { language: appLanguage } = useLanguagePreference();
  const { system: measurementSystem } = useMeasurementPreference();
  const { units } = useUnitSystemPreference();
  const unitLanguage = resolveCulinaryLanguage(language, appLanguage);
  const [loading, setLoading] = useState(false);
  const [applyingName, setApplyingName] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<SubstitutionAlternative[]>([]);
  const [error, setError] = useState<string | null>(null);
  const sheetGone = useAfterSheetDismiss();

  useEffect(() => {
    if (!visible || !ingredient) return;

    let isMounted = true;
    setLoading(true);
    setError(null);
    setAlternatives([]);
    setApplyingName(null);

    suggestSubstitution(ingredient, recipeTitle, otherIngredients, language)
      .then((result) => {
        if (!isMounted) return;
        if (result.status === 'failed' || !result.alternatives) {
          const message = serverErrorText(result, t, appLanguage, 'recipe.swapFailed', SWAP_ERROR_KEYS);
          setError(message);
          announce(message);
          return;
        }
        setAlternatives(result.alternatives);
        announce(t('a11y.suggestionsReady'));
      })
      .catch(() => {
        if (!isMounted) return;
        setError(t('recipe.swapFailed'));
        announce(t('recipe.swapFailed'));
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, ingredient?.name, language]);

  async function handleApply(alt: SubstitutionAlternative) {
    if (!ingredient || applyingName) return;
    setApplyingName(alt.name);
    setError(null);

    let nextInstructions = patchInstructionsForSubstitution(
      instructions,
      ingredient.name,
      alt.name,
    );

    try {
      const result = await rewriteInstructionsForSubstitution(
        // The steps are the recipe's own, so the amounts written into them have to be too.
        scale === 1 ? ingredient : scaleIngredient(ingredient, 1 / scale),
        scale === 1 ? alt : { ...alt, ...scaleIngredient(alt, 1 / scale) },
        instructions,
        recipeTitle,
        language,
      );
      if (result.status === 'ok' && result.instructions?.length) {
        // A rewrite without exactly the recipe's steps isn't used (PIN-186).
        nextInstructions = mergeRewrittenInstructions(instructions, result.instructions) ?? nextInstructions;
      }
    } catch {
      // Local name patch already prepared above.
    }

    // The swap lands on the recipe once the sheet has gone (iOS stall, PIN-207).
    sheetGone.run(() => onApply(alt, nextInstructions));
    setApplyingName(null);
    onClose();
  }

  return (
    <SheetModal
      trackId="substitution.sheet"
      visible={visible}
      onClose={onClose}
      onDismiss={sheetGone.onDismiss}
      title={t('recipe.swapTitle')}
    >
      <ScrollView className="flex-1 px-5" showsVerticalScrollIndicator={false}>
        {ingredient && (
          <View
            className="mb-5 rounded-3xl border p-4"
            style={{ borderColor: colors.border, backgroundColor: colors.background }}
            accessible
          >
            <Text className="mb-1 text-xs font-medium" style={{ color: colors.textSecondary }}>
              {t('recipe.swapInsteadOf')}
            </Text>
            <Text className="text-lg font-bold" style={{ color: colors.text }}>
              {displayIngredientAmount(ingredient, {
                system: measurementSystem,
                language: unitLanguage,
                units,
              })}{' '}
              {ingredient.name}
            </Text>
          </View>
        )}

        {loading && (
          <View className="items-center py-12" accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.primary} size="large" />
            <Text className="mt-3 text-sm" style={{ color: colors.textSecondary }}>
              {t('recipe.swapFinding')}
            </Text>
          </View>
        )}

        {!loading && error && (
          <View
            className="rounded-2xl border px-4 py-3"
            style={{ borderColor: colors.dangerSoft, backgroundColor: colors.dangerSoft }}
          >
            <Text className="text-sm" style={{ color: colors.danger }}>
              {error}
            </Text>
          </View>
        )}

        {!loading &&
          alternatives.map((alt) => {
            const isApplying = applyingName === alt.name;
            const disabled = applyingName != null;
            return (
              <View
                key={alt.name}
                className="mb-3 rounded-3xl border p-4"
                style={{ borderColor: colors.border, backgroundColor: colors.background }}
              >
                <Text
                  className="mb-1 text-base font-bold"
                  style={{ color: colors.text }}
                  accessibilityRole="header"
                >
                  {displayIngredientAmount(alt, {
                    system: measurementSystem,
                    language: unitLanguage,
                    units,
                  })}{' '}
                  {alt.name}
                </Text>
                <Text className="mb-3 text-sm leading-5" style={{ color: colors.textSecondary }}>
                  {alt.reason}
                </Text>
                <Pressable trackId="substitution.apply"
                  className="items-center rounded-full py-3 active:opacity-80"
                  style={{
                    backgroundColor: colors.primary,
                    opacity: disabled && !isApplying ? 0.5 : 1,
                  }}
                  disabled={disabled}
                  onPress={() => void handleApply(alt)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isApplying ? t('recipe.swapUpdatingSteps') : t('a11y.useSubstitute', { name: alt.name })
                  }
                  accessibilityState={{ disabled, busy: isApplying }}
                >
                  {isApplying ? (
                    <View className="flex-row items-center gap-2">
                      <ActivityIndicator color={colors.onPrimary} size="small" />
                      <Text className="flex-shrink text-sm font-bold" style={{ color: colors.onPrimary }}>
                        {t('recipe.swapUpdatingSteps')}
                      </Text>
                    </View>
                  ) : (
                    <Text className="text-sm font-bold" style={{ color: colors.onPrimary }}>
                      {t('recipe.swapUseThis')}
                    </Text>
                  )}
                </Pressable>
              </View>
            );
          })}
        <View className="h-4" />
      </ScrollView>
    </SheetModal>
  );
}
