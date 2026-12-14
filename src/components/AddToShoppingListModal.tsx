import Ionicons from '@expo/vector-icons/Ionicons';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Pressable } from '@/components/ui/Pressable';
import { useTranslation } from 'react-i18next';

import { SheetModal } from '@/components/SheetModal';
import { useStaples } from '@/hooks/useStaples';
import { usePantry } from '@/hooks/usePantry';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useMeasurementPreference } from '@/hooks/useMeasurementPreference';
import { useUnitSystemPreference } from '@/hooks/useUnitSystemPreference';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce, CHROME_MAX_FONT_SCALE } from '@/lib/a11y';
import { haptics } from '@/lib/haptics';
import { resolveCulinaryLanguage } from '@shared/lib/culinaryUnits';
import { displayIngredientAmount } from '@shared/lib/displayIngredientAmount';
import { ingredientHeadings } from '@shared/lib/ingredientParts';
import { makeAtHome } from '@/lib/pantryHelpers';
import { pantryHomeNames } from '@shared/lib/pantry';
import { RecipeLanguageCode } from '@shared/lib/recipeLanguages';
import { Ingredient } from '@shared/types/recipe';

interface AddToShoppingListModalProps {
  visible: boolean;
  ingredients: Ingredient[];
  language?: RecipeLanguageCode | null;
  onClose: () => void;
  /** The ticked ones, once the sheet has gone (iOS stall, PIN-207). Says how saving went (PIN-199). */
  onConfirm: (selected: Ingredient[]) => void;
}

/**
 * Lets the user pick which scaled ingredients to merge into the shopping list.
 * Pantry staples and what's in the pantry start unchecked.
 */
export function AddToShoppingListModal({
  visible,
  ingredients,
  language = null,
  onClose,
  onConfirm,
}: AddToShoppingListModalProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { language: appLanguage } = useLanguagePreference();
  const { system: measurementSystem } = useMeasurementPreference();
  const { units } = useUnitSystemPreference();
  const { staples: pantryStaples, keepStaple } = useStaples();
  // Staples and what's in the pantry (PIN-181) start unticked. The pantry is read quietly; without it, staples only.
  const { items: pantryItems } = usePantry(visible);
  const atHome = useMemo(
    () => makeAtHome(pantryHomeNames(pantryItems, pantryStaples)),
    [pantryItems, pantryStaples],
  );
  const unitLanguage = resolveCulinaryLanguage(language, appLanguage);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const sheetGone = useAfterSheetDismiss();
  const done = useRef(false);
  useEffect(() => {
    if (visible) done.current = false;
  }, [visible]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setSelected(
      new Set(
        ingredients.flatMap((ing, index) =>
          atHome(ing.name) ? [] : [index],
        ),
      ),
    );
    setError(null);
  }, [visible, ingredients, atHome]);

  const headings = useMemo(() => ingredientHeadings(ingredients), [ingredients]);
  const selectedCount = selected.size;
  const allSelected = useMemo(
    () => ingredients.length > 0 && selectedCount === ingredients.length,
    [ingredients.length, selectedCount],
  );

  function toggleIndex(index: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function toggleAll() {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(ingredients.map((_, index) => index)));
    }
  }

  function handleConfirm() {
    const picked = ingredients.filter((_, index) => selected.has(index));
    if (picked.length === 0) {
      setError(t('addToList.pickOne'));
      announce(t('addToList.pickOne'));
      return;
    }

    // A second tap while the sheet slides away.
    if (done.current) return;
    done.current = true;
    sheetGone.run(() => onConfirm(picked));
    onClose();
  }

  return (
    <SheetModal
      trackId="add_to_list.sheet"
      visible={visible}
      onClose={onClose}
      onDismiss={sheetGone.onDismiss}
      title={t('addToList.title')}
      footer={
        <View className="border-t px-5 py-4" style={{ borderColor: colors.border }}>
          <Pressable
            trackId="add_to_list.add"
            className="items-center rounded-full py-3.5 active:opacity-80"
            style={{
              backgroundColor: colors.primary,
              opacity: selectedCount === 0 ? 0.7 : 1,
            }}
            disabled={selectedCount === 0}
            onPress={handleConfirm}
            accessibilityRole="button"
            accessibilityLabel={t('addToList.add', {
              count: selectedCount,
            })}
            accessibilityState={{ disabled: selectedCount === 0 }}
          >
            <Text className="text-sm font-bold" style={{ color: colors.onPrimary }}>
              {t('addToList.add', {
                count: selectedCount,
              })}
            </Text>
          </Pressable>
        </View>
      }
    >
      <View className="flex-row items-center justify-between px-5 pb-3">
        <Text className="flex-shrink text-sm" style={{ color: colors.textSecondary }}>
          {t('addToList.selected', { selected: selectedCount, total: ingredients.length })}
        </Text>
        <Pressable
          trackId="add_to_list.toggle_all"
          onPress={toggleAll}
          className="min-h-[44px] justify-center active:opacity-70"
          hitSlop={6}
          accessibilityRole="button"
        >
          <Text className="text-sm font-semibold" style={{ color: colors.primary }}>
            {t(allSelected ? 'addToList.deselectAll' : 'addToList.selectAll')}
          </Text>
        </Pressable>
      </View>

      <ScrollView className="flex-1 px-5" showsVerticalScrollIndicator={false}>
        <View
          className="mb-4 rounded-3xl border px-4"
          style={{ borderColor: colors.border, backgroundColor: colors.surface }}
        >
          {ingredients.map((ing, index) => {
            const isOn = selected.has(index);
            const inPantry = atHome(ing.name);
            const amount =
              displayIngredientAmount(ing, {
                system: measurementSystem,
                language: unitLanguage,
                units,
              }) || t('recipe.amountUnknown');
            return (
              <Fragment key={`${ing.name}-${index}`}>
                {headings[index] ? (
                  <View
                    className="border-b pb-2"
                    style={{ paddingTop: index > 0 ? 20 : 14, borderColor: colors.primarySoft }}
                  >
                    <Text className="text-sm font-bold" style={{ color: colors.text }} accessibilityRole="header">
                      {headings[index]}
                    </Text>
                  </View>
                ) : null}
                <View
                  className={`flex-row items-center gap-2 py-3.5 ${
                    index < ingredients.length - 1 ? 'border-b' : ''
                  }`}
                  style={
                    index < ingredients.length - 1
                      ? { borderColor: colors.primarySoft }
                      : undefined
                  }
                >
                  <Pressable
                    trackId="add_to_list.item.toggle"
                    className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80"
                    onPress={() => {
                      haptics.tick();
                      toggleIndex(index);
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isOn }}
                    accessibilityLabel={[ing.name, amount, inPantry ? t('addToList.inPantry') : null]
                      .filter(Boolean)
                      .join(', ')}
                  >
                    <View
                      className="h-6 w-6 items-center justify-center rounded-md border-2"
                      style={{
                        borderColor: isOn ? colors.primary : colors.textSecondary,
                        backgroundColor: isOn ? colors.primary : 'transparent',
                      }}
                    >
                      {isOn ? <Ionicons name="checkmark" size={14} color={colors.onPrimary} /> : null}
                    </View>
                    <View className="min-w-0 flex-1">
                      <Text
                        className="text-base font-medium"
                        style={{ color: colors.text, paddingEnd: 8 }}
                      >
                        {ing.name}
                      </Text>
                      {inPantry ? (
                        <Text className="mt-0.5 text-[11px]" style={{ color: colors.textSecondary }}>
                          {t('addToList.inPantry')}
                        </Text>
                      ) : null}
                    </View>
                    <Text
                      className="flex-shrink text-sm tabular-nums"
                      style={{ color: colors.textSecondary, maxWidth: '45%' }}
                    >
                      {amount}
                    </Text>
                  </Pressable>
                  {!inPantry ? (
                  <Pressable
                    trackId="add_to_list.item.keep_staple"
                    onPress={() => {
                      keepStaple(ing.name);
                      setSelected((prev) => {
                        const next = new Set(prev);
                        next.delete(index);
                        return next;
                      });
                    }}
                    hitSlop={8}
                    className="min-h-[44px] justify-center px-1 active:opacity-70"
                    accessibilityRole="button"
                    accessibilityLabel={t('addToList.keepThisLabel', { name: ing.name })}
                  >
                    <Text
                      className="text-[11px] font-semibold"
                      style={{ color: colors.accent }}
                      maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
                    >
                      {t('addToList.keepThis')}
                    </Text>
                  </Pressable>
                  ) : null}
                </View>
              </Fragment>
            );
          })}
        </View>

        {error ? (
          <View
            className="mb-4 rounded-2xl border px-4 py-3"
            style={{ borderColor: colors.dangerSoft, backgroundColor: colors.dangerSoft }}
          >
            <Text className="text-sm" style={{ color: colors.danger }}>
              {error}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SheetModal>
  );
}
