import { LinearGradient } from 'expo-linear-gradient';
import { memo, useLayoutEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { AvoidFlagChip, type AvoidFlag } from '@/components/AvoidFlagChip';
import { CookieMark } from '@/components/CookieMark';
import { RecipeImage } from '@/components/RecipeImage';
import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, KitIcon, MIN_TOUCH, usePhotoColors, withAlpha, type IconName, type PhotoColors } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { CHROME_MAX_FONT_SCALE } from '@/lib/a11y';
import { usePhotoShade } from '@/lib/photoShade';
import { formatRecipeDuration } from '@shared/lib/formatRecipeDuration';
import type { CardSave } from '@shared/lib/hubSaves';
import { petTreatLabel } from '@shared/lib/petTreats';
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
  /** `card`: a tall photo with the name on it, for a grid. `row`: a thumbnail beside the name. */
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

/** The card's shape, for its loading outline (PageSkeletons.tsx). `photo` is how much of its height the photo takes. */
export const CARD = { radius: 26, ratio: 0.7, photo: 0.88 } as const;
export const ROW = { radius: 22, photo: 72 } as const;

/**
 * How strong the shade is where the words start. Above them it fades out over FADE points; below, it is solid before
 * the photo ends. Sized in points from the words up, so they read however many lines and however large the text.
 */
export const SHADE_UNDER_WORDS = 0.86;
const FADE = 88;

/**
 * One recipe, as a photo card or a row: the photo, the name, the time, and the heart and "…" (or, in the Hub, a save
 * button). Shared by the Library and the Hub.
 *
 * The card is a tall photo, since most covers are tall video frames. It fades at the bottom into a dark shade of its
 * own colour (usePhotoShade), the same in light and dark, and the words sit there. Until the shade is known it is the
 * pack's scrim. Small marks may sit at the top of the photo: the sparkle on a picture Pinch drew, so it is never taken
 * for a real one, and foods the cook avoids. A recipe the cook made their own says "Your version", in words only: the
 * sparkle means a picture Pinch drew. A treat for a pet says for which (PIN-243), so it is never taken for dinner.
 *
 * A card without a photo, or whose photo can't be loaded, is a soft tile in the theme's own colours instead (PIN-262).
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
  const overPhoto = usePhotoColors();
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

  const treat = petTreatLabel(recipe, t);
  const own = !treat && isOwnVersion(recipe) ? t('madeYours.yourVersion') : null;

  // A photo that can't be loaded is the same as none.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const found = recipeCover(recipe);
  const cover = found.url && found.url === failedUrl ? { ...found, url: undefined, generated: false } : found;
  const photo: PhotoColors = cover.url
    ? overPhoto
    : {
        scrim: colors.primarySoft,
        onScrim: colors.text,
        onScrimMuted: colors.textSecondary,
        scrimPrimary: colors.primaryText,
        onScrimPrimary: colors.surface,
      };
  /** Behind a mark or a button at the top of the card. */
  const markGround = cover.url ? withAlpha(photo.scrim, SCRIM_UNDER_MARK) : colors.surface;

  // Remembered by address, so a changed photo waits for its own load.
  const [loaded, setLoaded] = useState<{ url: string; source: string } | null>(null);
  const shade = usePhotoShade(card ? cover.url : undefined, loaded && loaded.url === cover.url ? loaded.source : null) ?? photo.scrim;
  const picture = cover.url ? (
    <RecipeImage
      uri={cover.url}
      whole={cover.own}
      variant={card ? 'compact' : 'thumb'}
      size={card ? 'card' : 'row'}
      ratio={card ? CARD.ratio / CARD.photo : 1}
      markCorner={card ? 'top-start' : undefined}
      aiGenerated={cover.generated}
      failedContent={<PhotoFailed onShown={() => setFailedUrl(cover.url ?? null)} />}
      borderRadius={card ? 0 : 16}
      onLoad={card ? (source) => cover.url && setLoaded({ url: cover.url, source }) : undefined}
      style={card ? styles.photo : { width: ROW.photo, height: ROW.photo }}
    />
  ) : (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        card ? styles.photo : { width: ROW.photo, height: ROW.photo },
        styles.center,
        card ? { paddingBottom: 48 } : { borderRadius: 16, backgroundColor: colors.backgroundElement },
      ]}
    >
      <CookieMark size={card ? 52 : 28} color={card ? photo.scrimPrimary : colors.primaryText} holeColor={card ? shade : undefined} />
    </View>
  );

  const name = (
    <Text
      numberOfLines={2}
      color={card ? photo.onScrim : undefined}
      // The card can't grow with its words.
      maxFontSizeMultiplier={card ? CHROME_MAX_FONT_SCALE : undefined}
      style={{
        ...type.font('display', card ? 'semibold' : 'bold'),
        fontSize: 16,
        lineHeight: type.rtl ? 22 : 20,
        letterSpacing: type.tracking(-0.01, 16),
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
        bare
        iconColor={photo.onScrim}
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
      iconColor={photo.onScrim}
      ground={markGround}
      trackId={save.saved ? `${trackId}.open_saved` : `${trackId}.save`}
      onPress={!save.saved ? save.onSave : savedId && onOpenSaved ? () => onOpenSaved(savedId) : undefined}
    />
  ) : null;

  const more = onMore ? (
    <IconButton
      icon="ellipsis-vertical"
      iconSize={18}
      color={card ? photo.onScrim : undefined}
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
    accessibilityLabel: [title, treat, time, own, flag?.label].filter(Boolean).join(', '),
    accessibilityActions: onLongPress ? [{ name: 'longpress', label: t('library.recipeActions') }] : undefined,
    onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => {
      if (event.nativeEvent.actionName === 'longpress') onLongPress?.();
    },
  };
  const entering = animateEnter ? FadeInDown.delay(Math.min(index * 60, 360)).springify() : undefined;

  if (card) {
    const marks = flag && !treat ? (
      <AvoidFlagChip flag={flag} />
    ) : (treat ?? own) ? (
      <OwnMark label={(treat ?? own)!} color={photo.onScrim} ground={markGround} />
    ) : null;
    const corner = heart ?? saveButton;
    return (
      <Animated.View entering={entering} style={styles.card}>
        <PressScale>
          {(pressProps) => (
            <View style={[styles.clip, { backgroundColor: shade }]}>
              <Pressable {...openProps} {...pressProps} style={StyleSheet.absoluteFill}>
                {picture}
                {cover.url ? (
                  // Behind the heart and the marks, so they show on a pale photo.
                  <LinearGradient
                    colors={[withAlpha(photo.scrim, 0.5), withAlpha(photo.scrim, 0.2), withAlpha(photo.scrim, 0)]}
                    style={styles.top}
                  />
                ) : null}
                <View style={styles.bottom}>
                  <LinearGradient
                    colors={[0, 0.1, 0.36, 0.66, SHADE_UNDER_WORDS].map((alpha) => withAlpha(shade, alpha)) as Stops}
                    locations={[0, 0.3, 0.56, 0.8, 1]}
                    style={{ height: FADE }}
                  />
                  <View style={styles.words}>
                    <LinearGradient
                      colors={[withAlpha(shade, SHADE_UNDER_WORDS), shade, shade]}
                      locations={[0, 0.45, 1]}
                      style={StyleSheet.absoluteFill}
                    />
                    {name}
                    <View style={styles.time}>
                      {time ? (
                        <Text
                          numberOfLines={1}
                          color={photo.onScrimMuted}
                          maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
                          style={{ ...type.font('body', 'medium'), fontSize: 13, lineHeight: 18 }}
                        >
                          {time}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </View>
                {marks ? (
                  // After the sparkle, which is drawn with the photo, and clear of the button.
                  <View style={[styles.marks, { start: cover.generated ? 38 : 12, end: corner ? MIN_TOUCH + 2 : 12 }]}>{marks}</View>
                ) : null}
              </Pressable>
              {corner ? <View style={styles.corner}>{corner}</View> : null}
              {more ? <View style={styles.more}>{more}</View> : null}
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.edge, { borderColor: withAlpha(photo.onScrim, 0.1) }]} />
            </View>
          )}
        </PressScale>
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
            {(treat ?? own) ? (
              <Text variant="caption" weight="semibold" tone="primary" numberOfLines={1}>
                {treat ?? own}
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

/** Behind words on the bare photo: `onScrim` reads at AA on it over any photo. */
export const SCRIM_UNDER_MARK = 0.66;

type Stops = [string, string, ...string[]];

/** In place of a photo that can't be loaded: tells the card, which then draws itself as one without a photo. */
function PhotoFailed({ onShown }: { onShown: () => void }) {
  // Before it is painted, so the card never shows half of each look.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(onShown, []);
  return null;
}

/** Sinks a little while its content is pressed. Still when the phone asks for reduced motion. */
function PressScale({ children }: { children: (pressProps: { onPressIn: () => void; onPressOut: () => void }) => ReactNode }) {
  const still = useReducedMotion();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const to = (value: number, duration: number) => () => {
    if (!still) scale.value = withTiming(value, { duration, easing: Easing.out(Easing.cubic) });
  };
  return <Animated.View style={style}>{children({ onPressIn: to(0.97, 120), onPressOut: to(1, 260) })}</Animated.View>;
}

/** "Your version" on the photo: adapted, remixed or edited since it was saved. Or which pet a treat is for. The card's label reads it out. */
function OwnMark({ label, color, ground }: { label: string; color: string; ground: string }) {
  const type = useTypography();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        alignSelf: 'flex-start',
        maxWidth: '100%',
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
        backgroundColor: ground,
      }}
    >
      <Text numberOfLines={1} color={color} style={{ ...type.font('body', 'semibold'), fontSize: 12, lineHeight: 16 }}>
        {label}
      </Text>
    </View>
  );
}

/** A 44 pt target around an icon on a photo: `bare`, in a dark circle, or filled in the brand colour when `filled`. */
function PhotoButton({
  icon,
  label,
  trackId,
  onPress,
  selected,
  filled = false,
  bare = false,
  big = false,
  iconColor,
  ground,
}: {
  icon: IconName;
  label: string;
  trackId: string;
  onPress?: () => void;
  selected?: boolean;
  filled?: boolean;
  bare?: boolean;
  /** In a row, beside the words: the whole 44 pt is the button. */
  big?: boolean;
  iconColor: string;
  /** The circle behind the icon, when it isn't `filled`, `bare` or `big`. */
  ground?: string;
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
            backgroundColor: filled
              ? colors.primary
              : big
                ? colors.backgroundElement
                : bare
                  ? undefined
                  : ground,
          },
        ]}
      >
        <KitIcon icon={icon} size={bare ? 23 : 20} color={filled ? colors.onPrimary : big ? colors.primaryText : iconColor} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, minWidth: 0 },
  clip: { aspectRatio: CARD.ratio, borderRadius: CARD.radius, borderCurve: 'continuous', overflow: 'hidden' },
  edge: { borderRadius: CARD.radius, borderCurve: 'continuous', borderWidth: HAIRLINE },
  photo: { width: '100%', height: `${CARD.photo * 100}%` },
  top: { position: 'absolute', top: 0, start: 0, end: 0, height: 76 },
  bottom: { position: 'absolute', bottom: 0, start: 0, end: 0 },
  words: { paddingHorizontal: 14, paddingBottom: 5 },
  // In line with the "…" button, which is as tall as a touch target.
  time: { height: 32, justifyContent: 'center', paddingEnd: 28 },
  marks: { position: 'absolute', top: 12 },
  corner: { position: 'absolute', top: 1, end: 1 },
  more: { position: 'absolute', bottom: -1, end: 0 },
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
  center: { alignItems: 'center', justifyContent: 'center' },
  touch: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});
