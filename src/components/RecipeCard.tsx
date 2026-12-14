import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { AvoidFlagChip, type AvoidFlag } from '@/components/AvoidFlagChip';
import { CookieMark } from '@/components/CookieMark';
import { RecipeImage } from '@/components/RecipeImage';
import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, KitIcon, MIN_TOUCH, type IconName } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { recipeImageSource } from '@/lib/recipeImageSource';
import { formatRecipeDuration } from '@shared/lib/formatRecipeDuration';
import type { CardSave } from '@shared/lib/hubSaves';
import { recipeCover } from '@shared/lib/recipeCover';
import { isOwnVersion } from '@shared/lib/ownVersion';
import type { Recipe } from '@shared/types/recipe';

export type RecipeCardProps = {
  recipe: Recipe;
  onPress: () => void;
  /** Long-press opens the recipe actions menu (same as ⋯). */
  onLongPress?: () => void;
  /** Overflow menu (add to collection / rename / delete). Leave out where the card only opens (the Hub). */
  onMore?: () => void;
  onToggleFavorite?: () => void;
  /** The save button, in the heart's place (the Hub). `onOpenSaved` opens the recipe it made. */
  save?: CardSave;
  onOpenSaved?: (recipeId: string) => void;
  /** Stagger entrance delay index (list position). */
  index?: number;
  /** `card`: a glass photo card, for a grid. `row`: a thumbnail beside the name. */
  variant?: 'row' | 'card';
  animateEnter?: boolean;
  /** Foods from the cook's avoid list, on a Hub card (PIN-180). */
  flag?: AvoidFlag;
  /**
   * Prefix for the admin Activity log ids: `<trackId>.open`, `.favorite`, `.more`, `.save`. A fixed string, like
   * 'library.recipe'.
   */
  trackId?: string;
};

/** The card's sizes, for its loading outline (PageSkeletons.tsx). The photo's shape is the same on the web. */
export const CARD = { radius: 23, photoRadius: 17, photoRatio: 1.36, frame: 6 } as const;
export const ROW = { radius: 22, photo: 72 } as const;

/** The photo behind the glass is drawn this small, blurred, then scaled up: a blur costs by the pixel. */
const BACK_SIZE = 0.2;
const BACK_SCALE = 1.25 / BACK_SIZE;
/** In the small picture's pixels. Android blurs a quarter-size copy of it, so it needs less. */
const BACK_BLUR = Platform.OS === 'android' ? 4 : 18;

/** The photo again, blurred over the whole card, so its colours carry on under the words. */
function GlassBack({ uri }: { uri: string }) {
  return (
    <Image
      source={recipeImageSource(uri)}
      style={styles.back}
      contentFit="cover"
      blurRadius={BACK_BLUR}
      enforceEarlyResizing
      recyclingKey={uri}
      transition={200}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    />
  );
}

/**
 * One recipe, as a glass card or a row (PIN-226, the web's RecipeCard): the photo, the name, the time, and the heart
 * and "…" (or, in the Hub, a save button). Shared by the Library and the Hub.
 *
 * Every card is the same size: the name always takes two lines' room. The words sit on `glassStrong`, which reads at
 * AA over any photo in every theme pack (themes.test.ts). Two small marks may sit on the photo: the sparkle on a
 * picture Pinch drew, so it is never taken for a real one, and foods the cook avoids. A recipe the cook made their own
 * says "Your version", in words only: the sparkle means a picture Pinch drew.
 */
export const RecipeCard = memo(function RecipeCard({
  recipe,
  onPress,
  onLongPress,
  onMore,
  onToggleFavorite,
  save,
  onOpenSaved,
  index = 0,
  variant = 'row',
  trackId = 'recipe_row',
  animateEnter = true,
  flag,
}: RecipeCardProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const type = useTypography();
  const isFavorite = recipe.is_favorite === true;
  const card = variant === 'card';
  const title = recipe.display_title ?? recipe.title;
  const time =
    recipe.estimated_time_minutes != null
      ? formatRecipeDuration(recipe.estimated_time_minutes, {
          minutes: t('recipe.durationMin'),
          hours: t('recipe.durationHr'),
        })
      : null;

  const own = isOwnVersion(recipe) ? t('madeYours.yourVersion') : null;

  const cover = recipeCover(recipe);
  const picture = cover.url ? (
    <RecipeImage
      uri={cover.url}
      whole={cover.own}
      variant={card ? 'compact' : 'thumb'}
      aiGenerated={cover.generated}
      borderRadius={card ? CARD.photoRadius : 16}
      style={card ? styles.fill : { width: ROW.photo, height: ROW.photo }}
    />
  ) : (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        card ? styles.fill : { width: ROW.photo, height: ROW.photo },
        styles.center,
        { borderRadius: card ? CARD.photoRadius : 16, backgroundColor: card ? colors.surface : colors.backgroundElement },
      ]}
    >
      <CookieMark size={card ? 44 : 28} color={colors.primaryText} />
    </View>
  );

  const name = (
    <Text
      numberOfLines={2}
      style={{
        ...type.font('display', card ? 'medium' : 'bold'),
        fontSize: card ? 15 : 16,
        lineHeight: type.rtl ? 22 : 20,
        letterSpacing: type.tracking(-0.01, 16),
        // Two lines' room, so every card is the same height.
        minHeight: card ? (type.rtl ? 44 : 40) : undefined,
      }}
    >
      {title}
    </Text>
  );

  const heart = onToggleFavorite ? (
    card ? (
      <PhotoButton
        icon={isFavorite ? 'heart' : 'heart-outline'}
        label={t(isFavorite ? 'a11y.removeRecipeFromFavorites' : 'a11y.addRecipeToFavorites', { name: title })}
        selected={isFavorite}
        trackId={`${trackId}.favorite`}
        onPress={onToggleFavorite}
      />
    ) : (
      <IconButton
        icon={isFavorite ? 'heart' : 'heart-outline'}
        iconSize={20}
        color={isFavorite ? colors.primaryText : undefined}
        label={t(isFavorite ? 'a11y.removeRecipeFromFavorites' : 'a11y.addRecipeToFavorites', { name: title })}
        selected={isFavorite}
        trackId={`${trackId}.favorite`}
        onPress={onToggleFavorite}
      />
    )
  ) : null;

  const savedId = save?.saved ? save.recipeId : null;
  const saveButton = save ? (
    <PhotoButton
      icon={save.saved ? 'checkmark' : 'add'}
      label={
        !save.saved ? t('home.save', { name: title }) : savedId ? t('home.openSaved', { name: title }) : t('library.saved')
      }
      filled={save.saved}
      big={!card}
      trackId={save.saved ? `${trackId}.open_saved` : `${trackId}.save`}
      onPress={!save.saved ? save.onSave : savedId && onOpenSaved ? () => onOpenSaved(savedId) : undefined}
    />
  ) : null;

  const more = onMore ? (
    <IconButton
      icon="ellipsis-vertical"
      iconSize={18}
      color={card ? colors.text : undefined}
      label={t('a11y.recipeActionsFor', { name: title })}
      trackId={`${trackId}.more`}
      onPress={onMore}
    />
  ) : null;

  const openProps = {
    trackId: `${trackId}.open`,
    onPress,
    onLongPress,
    accessibilityRole: 'button' as const,
    // One VoiceOver/TalkBack stop per recipe instead of a fragment per line.
    accessibilityLabel: [title, time, own, flag?.label].filter(Boolean).join(', '),
    accessibilityActions: onLongPress ? [{ name: 'longpress', label: t('library.recipeActions') }] : undefined,
    onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => {
      if (event.nativeEvent.actionName === 'longpress') onLongPress?.();
    },
  };
  const entering = animateEnter ? FadeInDown.delay(Math.min(index * 60, 360)).springify() : undefined;

  if (card) {
    return (
      <Animated.View entering={entering} style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
        <View style={styles.clip}>
          {cover.url ? <GlassBack uri={cover.url} /> : null}
          <Pressable {...openProps} style={({ pressed }) => (pressed ? { opacity: 0.85 } : null)}>
            <View style={{ backgroundColor: colors.glass, padding: CARD.frame, paddingBottom: 0 }}>
              <View style={{ aspectRatio: CARD.photoRatio }}>
                {picture}
                {flag ? (
                  // Room at the end for the sparkle mark.
                  <View style={{ position: 'absolute', bottom: 8, start: 8, end: 30 }}>
                    <AvoidFlagChip flag={flag} />
                  </View>
                ) : own ? (
                  <View style={{ position: 'absolute', bottom: 8, start: 8, end: 30 }}>
                    <OwnMark label={own} />
                  </View>
                ) : null}
              </View>
            </View>
            {/* The tint is at full strength before the first letter, so the name reads over any photo. */}
            <LinearGradient colors={[colors.glass, colors.glassStrong]} style={{ height: 10 }} />
            <View style={{ backgroundColor: colors.glassStrong, paddingStart: 14, paddingEnd: 10 }}>
              {name}
              <View style={{ height: MIN_TOUCH, justifyContent: 'center', paddingEnd: 36 }}>
                {time ? (
                  <Text numberOfLines={1} style={{ ...type.font('body', 'regular'), fontSize: 13, lineHeight: 18 }}>
                    {time}
                  </Text>
                ) : null}
              </View>
            </View>
          </Pressable>
          {heart ?? saveButton ? <View style={{ position: 'absolute', top: 7, end: 7 }}>{heart ?? saveButton}</View> : null}
          {more ? <View style={{ position: 'absolute', bottom: 0, end: 2 }}>{more}</View> : null}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.edge, { borderColor: colors.glassEdge }]} />
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View entering={entering}>
      <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Pressable
          {...openProps}
          style={({ pressed }) => [
            { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
            pressed ? { opacity: 0.85 } : null,
          ]}
        >
          {picture}
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            {name}
            {time ? (
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {time}
              </Text>
            ) : null}
            {own ? (
              <Text variant="caption" weight="semibold" tone="primary" numberOfLines={1}>
                {own}
              </Text>
            ) : null}
            {flag ? <AvoidFlagChip flag={flag} /> : null}
          </View>
        </Pressable>
        {heart}
        {more}
        {saveButton}
      </View>
    </Animated.View>
  );
});

/** "Your version" on the photo: adapted, remixed or edited since it was saved. The card's label reads it out. */
function OwnMark({ label }: { label: string }) {
  const { colors } = useThemePreference();
  const type = useTypography();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        alignSelf: 'flex-start',
        maxWidth: '100%',
        borderRadius: 999,
        borderWidth: HAIRLINE,
        borderColor: colors.glassEdge,
        paddingHorizontal: 8,
        paddingVertical: 3,
        backgroundColor: colors.glassStrong,
      }}
    >
      <Text numberOfLines={1} style={{ ...type.font('body', 'semibold'), fontSize: 12, lineHeight: 16 }}>
        {label}
      </Text>
    </View>
  );
}

/** A 44 pt target around a small round button: glass on a photo, or filled in the brand colour when `filled`. */
function PhotoButton({
  icon,
  label,
  trackId,
  onPress,
  selected,
  filled = false,
  big = false,
}: {
  icon: IconName;
  label: string;
  trackId: string;
  onPress?: () => void;
  selected?: boolean;
  filled?: boolean;
  /** In a row, beside the words: the whole 44 pt is the button. */
  big?: boolean;
}) {
  const { colors } = useThemePreference();
  const size = big ? MIN_TOUCH : 34;
  return (
    <Pressable
      trackId={trackId}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      style={({ pressed }) => [styles.touch, big ? { marginEnd: 6 } : null, pressed ? { opacity: 0.7 } : null]}
    >
      <View
        style={[
          styles.center,
          {
            width: size,
            height: size,
            borderRadius: big ? 14 : size / 2,
            borderWidth: big ? 0 : HAIRLINE,
            borderColor: colors.glassEdge,
            backgroundColor: filled ? colors.primary : big ? colors.backgroundElement : colors.glassStrong,
          },
        ]}
      >
        <KitIcon icon={icon} size={20} color={filled ? colors.onPrimary : big ? colors.primaryText : colors.text} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The shadow is on the outside view: one that clips its corners can't have one.
  card: {
    flex: 1,
    minWidth: 0,
    borderRadius: CARD.radius,
    boxShadow: '0 0 0 1px rgba(20,16,30,0.07), 0 4px 14px rgba(20,16,30,0.13)',
  },
  clip: { borderRadius: CARD.radius, overflow: 'hidden' },
  edge: { borderRadius: CARD.radius, borderWidth: 1.5 },
  back: {
    position: 'absolute',
    top: `${(1 - BACK_SIZE) * 50}%`,
    start: `${(1 - BACK_SIZE) * 50}%`,
    width: `${BACK_SIZE * 100}%`,
    height: `${BACK_SIZE * 100}%`,
    transform: [{ scale: BACK_SCALE }],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 92,
    borderRadius: ROW.radius,
    borderWidth: HAIRLINE,
    padding: 10,
    paddingEnd: 4,
  },
  fill: { width: '100%', height: '100%' },
  center: { alignItems: 'center', justifyContent: 'center' },
  touch: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});
