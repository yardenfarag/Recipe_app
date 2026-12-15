import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { usePhotoColors, withAlpha } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { recipeImageSource } from '@/lib/recipeImageSource';

type RecipeImageProps = {
  uri: string;
  /** List row, detail header chip, or legacy full-width hero. */
  variant?: 'thumb' | 'compact' | 'hero';
  style?: StyleProp<ViewStyle>;
  borderRadius?: number;
  /** Pass to expose the photo to screen readers; decorative (hidden) by default. */
  accessibilityLabel?: string;
  /** A picture Pinch drew (recipe.image_generated): shown whole, with a small sparkle mark in a corner. */
  aiGenerated?: boolean;
  /** The cook's own photo (recipeCover's `own`): not a video frame, so there are no bars to zoom past. */
  whole?: boolean;
  /** The frame's width divided by its height, to know how far to zoom past bars. Default: 1, or 16:9 for a hero. */
  ratio?: number;
  /** Where the sparkle mark goes. Default: the bottom corner at the reading end. */
  markCorner?: 'bottom-end' | 'top-start';
  /** The picture is on the screen. */
  onLoad?: () => void;
};

const VARIANT_DEFAULT_RADIUS = {
  thumb: 18,
  compact: 16,
  hero: 0,
} as const;

const VIDEO_RATIO = 9 / 16;

/**
 * How far to zoom a picture. Only YouTube's covers have bars: a Short sits in a wide picture with dimmed sides, and an
 * old cover has black above and below. The zoom is just enough for the part between the bars to fill the frame. Every
 * other picture is shown as it is: TikTok, Instagram and Facebook covers are tall frames with no bars.
 */
export function photoZoom(uri: string, ratio: number): number {
  if (!/^https?:\/\/[^/]*\bytimg\.com\//i.test(uri)) return 1;
  return Math.min(2, Math.max(4 / 3, ratio / VIDEO_RATIO));
}

/** A recipe's picture, cropped to its frame. */
export function RecipeImage({
  uri,
  variant = 'thumb',
  style,
  borderRadius = VARIANT_DEFAULT_RADIUS[variant],
  accessibilityLabel,
  aiGenerated = false,
  whole = false,
  ratio = variant === 'hero' ? 16 / 9 : 1,
  markCorner = 'bottom-end',
  onLoad,
}: RecipeImageProps) {
  const { colors } = useThemePreference();
  const photo = usePhotoColors();
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const scale = aiGenerated || whole ? 1 : photoZoom(uri, ratio);
  // The mark is the only thing that says the picture was drawn, so a screen reader hears it even
  // where the picture itself is decorative.
  const label = aiGenerated
    ? [accessibilityLabel, t('recipe.aiImage')].filter(Boolean).join(', ')
    : accessibilityLabel;
  const a11yProps = label
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: label }
    : { accessible: false, importantForAccessibility: 'no-hide-descendants' as const };
  const small = variant !== 'hero';

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (failed) {
    return (
      <View
        {...a11yProps}
        style={[
          styles.frame,
          { borderRadius, backgroundColor: colors.backgroundElement },
          variant === 'hero'
            ? styles.hero
            : variant === 'compact'
              ? styles.compact
              : styles.thumb,
          style,
        ]}
      >
        <View style={styles.placeholder}>
          <Ionicons name="restaurant" size={variant === 'hero' ? 40 : 28} color={colors.primaryText} />
        </View>
      </View>
    );
  }

  return (
    <View
      {...a11yProps}
      style={[
        styles.frame,
        { borderRadius, backgroundColor: colors.backgroundElement },
        variant === 'hero'
          ? styles.hero
          : variant === 'compact'
            ? styles.compact
            : styles.thumb,
        style,
      ]}
    >
      <Image
        source={recipeImageSource(uri)}
        style={[styles.image, { transform: [{ scaleX: scale }, { scaleY: scale }] }]}
        contentFit="cover"
        contentPosition="center"
        transition={200}
        recyclingKey={uri}
        onLoad={onLoad}
        onError={() => setFailed(true)}
      />
      {aiGenerated ? (
        <View
          testID="ai-image-mark"
          className={
            markCorner === 'top-start'
              ? 'absolute top-3 start-3 h-5 w-5'
              : small
                ? 'absolute bottom-1 end-1 h-5 w-5'
                : 'absolute bottom-2.5 end-2.5 h-7 w-7'
          }
          style={[styles.aiMark, { backgroundColor: withAlpha(photo.scrim, 0.7) }]}
        >
          <Ionicons name="sparkles" size={small ? 11 : 14} color={photo.onScrim} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  thumb: {
    width: 72,
    height: 72,
  },
  compact: {
    width: 64,
    height: 64,
  },
  hero: {
    width: '100%',
    height: 260,
  },
  image: {
    ...StyleSheet.absoluteFillObject,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Over a picture, so in the scrim colour, the same in light and dark (the web's bg-scrim/70).
  aiMark: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
  },
});
