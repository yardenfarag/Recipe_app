import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { SwapMoment } from '@/components/recipe/SwapMoment';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { KitIcon, MIN_TOUCH, Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { madeYoursLine, type MadeYoursItem, type Swap } from '@shared/lib/madeYours';

/** One button under the words: "Make it mine", or the invite to say how they cook. */
type Offer = { text: string; title?: string; label: string; trackId: string; onPress: () => void; onDismiss?: () => void };

/**
 * "Made yours" under the recipe's title: what fits this recipe to this cook, in one line ("For 2 · in grams · you have
 * 6 of 9"). A tap opens the sheet where it can be changed. With nothing to say yet, it can offer to make it theirs.
 * While it is being adapted it says so. Draws nothing when there is none of these.
 */
export function MadeYoursStrip({
  items,
  swaps,
  playSwaps,
  swapDelay,
  working = false,
  onOpen,
  onRevert,
  note,
  offer,
}: {
  items: MadeYoursItem[];
  /** Shown one by one right after the recipe was adapted. Empty: the line counts them. */
  swaps: Swap[];
  playSwaps: boolean;
  swapDelay: number;
  /** Being adapted right now (saved from the Hub a moment ago). */
  working?: boolean;
  onOpen: () => void;
  /** Adapted: back to the original. */
  onRevert?: () => void;
  /** "Always check the labels", for a cook with allergies. */
  note?: string;
  offer?: Offer | null;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  if (items.length === 0 && !working && !offer) return null;
  const line = items.length > 0 ? madeYoursLine(items, t) : '';

  return (
    <View testID="made-yours" style={{ borderRadius: Radii.inner, backgroundColor: colors.primarySoft, overflow: 'hidden' }}>
      {line ? (
        <Pressable
          trackId="recipe.made_yours.open"
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`${t('madeYours.title')}: ${line}`}
          accessibilityHint={t('madeYours.open')}
          style={({ pressed }) => ({
            minHeight: MIN_TOUCH,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingHorizontal: 14,
            paddingVertical: 12,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <KitIcon icon="sparkles" size={18} color={colors.primaryText} />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text variant="caption" weight="semibold" tone="primary">
              {t('madeYours.title')}
            </Text>
            <Text variant="bodySmall">{line}</Text>
          </View>
          <KitIcon icon="chevron-forward" size={16} color={colors.textSecondary} />
        </Pressable>
      ) : null}

      {working ? (
        <View
          accessible
          style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingTop: line ? 2 : 14, paddingBottom: 14 }}
        >
          <ActivityIndicator size="small" color={colors.primaryText} />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text variant="bodySmall" weight="semibold" tone="primary">
              {t('madeYours.fitting')}
            </Text>
            <Text variant="bodySmall">{t('madeYours.fittingHint')}</Text>
          </View>
        </View>
      ) : null}

      {swaps.length > 0 ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
          <SwapMoment swaps={swaps} play={playSwaps} delay={swapDelay} />
        </View>
      ) : null}

      {note || onRevert ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 6 }}>
          {note ? (
            <Text variant="caption" tone="muted">
              {note}
            </Text>
          ) : null}
          {onRevert ? (
            <Button variant="link" trackId="recipe.remix.revert" onPress={onRevert}>
              {t('recipe.revertOriginal')}
            </Button>
          ) : null}
        </View>
      ) : null}

      {offer ? (
        <View style={{ padding: 14, paddingTop: line ? 2 : 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              {offer.title ? <Text variant="h3">{offer.title}</Text> : null}
              <Text variant="bodySmall" tone={offer.title ? 'muted' : undefined}>
                {offer.text}
              </Text>
            </View>
            {offer.onDismiss ? (
              <IconButton
                icon="close"
                iconSize={18}
                label={t('common.close')}
                trackId={`${offer.trackId}.dismiss`}
                onPress={offer.onDismiss}
                style={{ marginTop: -8, marginEnd: -8 }}
              />
            ) : null}
          </View>
          <Button size="sm" icon="sparkles-outline" trackId={offer.trackId} onPress={offer.onPress}>
            {offer.label}
          </Button>
        </View>
      ) : null}
    </View>
  );
}
