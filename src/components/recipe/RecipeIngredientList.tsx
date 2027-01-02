import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { IngredientAmountText } from '@/components/IngredientAmountText';
import { RevealView } from '@/components/recipe/SnapReveal';
import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { HAIRLINE, KitIcon, Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { alsoUsedInLabel, repeatAmount, type Repeat } from '@shared/lib/ingredientParts';
import { ingredientRevealWindow } from '@shared/lib/snapReveal';

export type IngredientRowData = Repeat & {
  key: string;
  name: string;
  /** As shown: "2 tbsp", "a pinch", or "not in the source". Empty for a repeat without an amount. */
  amount: string;
  isPinch: boolean;
  avoid: 'allergy' | 'dislike' | null;
  /** The server cleared this row's grams/spoons; the written amount shows meanwhile (ADR 018). */
  updating: boolean;
  /** The heading to show above this row ("For the sauce"), on the first row of each part. */
  heading: string | null;
  /** The later parts that use this ingredient too. */
  alsoIn: string[];
};

const LARGE = { fontSize: 20, lineHeight: 28 } as const;

/**
 * The ingredients in one tile (PIN-177): a row each, the name at the start and the amount at the end in muted
 * figures, hairline dividers between them. A row the cook's avoid list flags gets a small icon; on a saved recipe
 * each row ends in a Swap button. A recipe made of parts has a heading over each one; in one without, an ingredient
 * listed twice shows once, with "+ 1 tbsp" under it. The rows follow the recipe text's direction, which can differ from the app's.
 */
export function RecipeIngredientList({
  rows,
  direction,
  rowDirection,
  onSwap,
  updatingLabel,
  reveal = null,
  large = false,
}: {
  rows: IngredientRowData[];
  direction: 'ltr' | 'rtl';
  /** 'row' when the recipe reads the same way as the app, 'row-reverse' when not. */
  rowDirection: 'row' | 'row-reverse';
  /** Opens Swap for the row at this index; left out where the recipe can't be changed. */
  onSwap?: (index: number) => void;
  updatingLabel: string;
  /** The Snap reveal's progress (PIN-192): the rows then appear one after another. */
  reveal?: SharedValue<number> | null;
  /** Bigger type, for cook mode (PIN-260). */
  large?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const type = useTypography();
  const start = direction === 'rtl' ? 'right' : 'left';
  const end = direction === 'rtl' ? 'left' : 'right';

  return (
    <Tile style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
      {rows.map((row, index) => {
        if (row.repeatOf !== null) return null;
        const repeats = rows.flatMap((repeat, at) =>
          repeat.repeatOf === index && (repeat.amount || repeat.note) ? [{ repeat, at }] : [],
        );
        const also = alsoUsedInLabel(t, row.alsoIn);
        const avoid = row.avoid && t(row.avoid === 'allergy' ? 'avoid.ingredientAllergy' : 'avoid.ingredientDislike');
        const spoken = [row.name, row.amount, also, avoid].filter(Boolean).join(', ');
        const rowStyle = {
          flexDirection: rowDirection,
          alignItems: 'center',
          gap: 10,
          minHeight: 52,
          paddingVertical: 8,
        } as const;
        const entryStyle = {
          borderBottomWidth: rows.slice(index + 1).some((next) => next.repeatOf === null) ? HAIRLINE : 0,
          borderBottomColor: colors.border,
        } as const;
        const content = (
          <>
            <View style={rowStyle}>
              {row.avoid ? (
                <KitIcon
                  icon={row.avoid === 'allergy' ? 'alert-circle' : 'remove-circle-outline'}
                  size={16}
                  color={row.avoid === 'allergy' ? colors.warning : colors.textSecondary}
                />
              ) : null}
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text
                  variant="body"
                  weight="medium"
                  accessibilityLabel={spoken}
                  style={{ ...(large ? LARGE : null), writingDirection: direction, textAlign: start }}
                >
                  {row.name}
                </Text>
                {also ? (
                  <View
                    // Said with the name above.
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={{
                      alignSelf: rowDirection === 'row' ? 'flex-start' : 'flex-end',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      borderRadius: Radii.pill,
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                      backgroundColor: colors.backgroundElement,
                    }}
                  >
                    <KitIcon icon="repeat" size={12} color={colors.textSecondary} />
                    <Text variant="caption" weight="semibold" tone="muted" style={{ flexShrink: 1 }}>
                      {also}
                    </Text>
                  </View>
                ) : null}
              </View>
              <View style={{ flexShrink: 1, maxWidth: '45%', alignItems: rowDirection === 'row' ? 'flex-end' : 'flex-start' }}>
                <IngredientAmountText
                  hideFromAccessibility
                  amount={row.amount}
                  isPinch={row.isPinch}
                  color={colors.textSecondary}
                  pinchColor={colors.primaryText}
                  writingDirection={direction}
                  textAlign={end}
                  large={large}
                />
                {row.updating ? (
                  <Text
                    tone="muted"
                    accessibilityLabel={`${row.name}, ${updatingLabel}`}
                    accessibilityState={{ busy: true }}
                    style={{ ...type.font('body', 'medium'), fontSize: 11, lineHeight: 14 }}
                  >
                    {updatingLabel}
                  </Text>
                ) : null}
              </View>
              {onSwap ? (
                <IconButton
                  icon="swap-horizontal"
                  iconSize={18}
                  label={t('a11y.swapIngredient', { name: row.name })}
                  trackId="recipe.ingredient.swap"
                  onPress={() => onSwap(index)}
                  style={{ marginVertical: -4 }}
                />
              ) : null}
            </View>
            {repeats.map(({ repeat, at }) => (
              <View key={repeat.key} style={{ ...rowStyle, minHeight: onSwap ? 44 : 28, paddingTop: 0 }}>
                <Text
                  variant={large ? 'body' : 'caption'}
                  tone="muted"
                  accessibilityLabel={[repeat.name, repeat.amount].filter(Boolean).join(', ')}
                  style={{ flex: 1, minWidth: 0, writingDirection: direction, textAlign: start }}
                >
                  {repeat.note ?? ''}
                </Text>
                <View style={{ flexShrink: 1, maxWidth: '45%' }}>
                  <IngredientAmountText
                    hideFromAccessibility
                    amount={repeatAmount(repeat.amount, repeat.note)}
                    isPinch={repeat.isPinch}
                    color={colors.textSecondary}
                    pinchColor={colors.primaryText}
                    writingDirection={direction}
                    textAlign={end}
                    large={large}
                  />
                </View>
                {onSwap ? (
                  <IconButton
                    icon="swap-horizontal"
                    iconSize={18}
                    label={t('a11y.swapIngredient', { name: repeat.name })}
                    trackId="recipe.ingredient.swap"
                    onPress={() => onSwap(at)}
                    style={{ marginVertical: -4 }}
                  />
                ) : null}
              </View>
            ))}
          </>
        );
        const heading = row.heading ? (
          <Text
            variant="body"
            weight="bold"
            accessibilityRole="header"
            style={{ ...type.font('display', 'bold'), ...(large ? LARGE : null), writingDirection: direction, textAlign: start }}
          >
            {row.heading}
          </Text>
        ) : null;
        const headingStyle = {
          paddingTop: index > 0 ? 22 : 12,
          paddingBottom: 8,
          borderBottomWidth: HAIRLINE,
          borderBottomColor: colors.border,
        } as const;
        if (!reveal) {
          return (
            <Fragment key={row.key}>
              {heading ? <View style={headingStyle}>{heading}</View> : null}
              <View style={entryStyle}>{content}</View>
            </Fragment>
          );
        }
        const [revealStart, revealEnd] = ingredientRevealWindow(index, rows.length);
        return (
          <Fragment key={row.key}>
            {heading ? (
              <RevealView progress={reveal} start={revealStart} end={revealEnd} rise={8} style={headingStyle}>
                {heading}
              </RevealView>
            ) : null}
            <RevealView progress={reveal} start={revealStart} end={revealEnd} rise={8} style={entryStyle}>
              {content}
            </RevealView>
          </Fragment>
        );
      })}
    </Tile>
  );
}
