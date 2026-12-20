import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { RecipeChatPanel } from '@/components/chat/RecipeChatPanel';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, KitIcon, Radii, usePhotoColors, withAlpha } from '@/components/ui/tokens';
import { useRecipeChat } from '@/hooks/useRecipeChat';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';
import { ASSISTANT_NAME } from '@shared/constants/assistant';
import type { ChatLanguage, RecipeRef } from '@shared/lib/recipeChat/types';

export type RecipeChatProps = {
  open: boolean;
  onClose: () => void;
  /** Where the server finds the recipe. */
  recipe: RecipeRef;
  recipeTitle: string;
  /** The language the recipe is shown in, when that is one the server can answer about. */
  view: ChatLanguage | null;
  /** The servings set on the page, when they differ from the recipe's own. */
  servings: number | null;
};

/**
 * "Ask" in the bar at the bottom of a recipe's page, next to "Start cooking": a tile with the mark and the word under
 * it, like a tab. Named, because a new thing isn't guessed from an icon, and narrow, because "Start cooking" needs
 * the room in every language.
 */
export function AskChatTile({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  return (
    <Pressable
      trackId="recipe_chat.open"
      accessibilityRole="button"
      accessibilityLabel={t('recipeChat.openLong', { name: ASSISTANT_NAME })}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 56,
        minWidth: 56,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        borderRadius: 16,
        borderWidth: HAIRLINE,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.backgroundElement : colors.surface,
      })}
    >
      <KitIcon icon="chatbubble-ellipses-outline" size={20} color={colors.primaryText} />
      <Text variant="caption" weight="semibold" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontSize: 12, lineHeight: 15 }}>
        {t('recipeChat.openShort')}
      </Text>
    </Pressable>
  );
}

/** The small bar at the top of a sheet that says it is a sheet. */
function Grabber() {
  const { colors } = useThemePreference();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: 10, backgroundColor: colors.border }}
    />
  );
}

/**
 * Pinchat over a recipe's page (PIN-245): the system page sheet, as the app's other sheets (SheetModal), with the
 * panel's own header in it. Keep it mounted while the page is: it holds the conversation, so an answer goes on
 * being written while the sheet is closed. Nothing for a guest.
 */
export function RecipeChatSheet({ open, onClose, recipe, recipeTitle, view, servings }: RecipeChatProps) {
  const session = useRecipeChat(recipe);
  const { colors } = useThemePreference();
  const { rtl } = useRtl();
  if (!session) return null;
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView
        style={{ flex: 1, backgroundColor: colors.background, direction: rtl ? 'rtl' : 'ltr' }}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
      >
        <Grabber />
        <RecipeChatPanel
          session={session}
          active={open}
          recipe={recipe}
          recipeTitle={recipeTitle}
          view={view}
          servings={servings}
          step={null}
          onClose={onClose}
        />
      </SafeAreaView>
    </Modal>
  );
}

/**
 * Pinchat over cook mode (PIN-245). Cook mode is a window of its own, and a second window over it would close or
 * reset it on some phones, so this is drawn inside cook mode's: a scrim and a panel that slides up. Cook mode stays
 * as it was underneath: the same step, the timer running. It is the same conversation as the sheet on the page.
 */
export function RecipeChatOverlay({
  open,
  onClose,
  recipe,
  recipeTitle,
  view,
  servings,
  step,
}: RecipeChatProps & {
  /** The step the cook is on. Null on the last screen. */
  step: { current: number; total: number } | null;
}) {
  const session = useRecipeChat(recipe);
  const { colors } = useThemePreference();
  const photo = usePhotoColors();
  const { rtl } = useRtl();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(false);
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  useEffect(() => {
    if (!mounted) return;
    const animation = Animated.timing(slide, {
      toValue: open ? 1 : 0,
      duration: open ? 280 : 200,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && !open) setMounted(false);
    });
    return () => animation.stop();
  }, [open, mounted, slide]);

  if (!session || !mounted) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={open ? 'auto' : 'none'} testID="recipe-chat-overlay">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(photo.scrim, 0.55), opacity: slide }]}>
        {/* The close button in the panel is the one a screen reader uses. */}
        <Pressable
          trackId="recipe_chat.scrim.close"
          onPress={onClose}
          accessible={false}
          importantForAccessibility="no"
          style={{ flex: 1 }}
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        style={{
          position: 'absolute',
          top: insets.top + 12,
          bottom: 0,
          left: 0,
          right: 0,
          paddingBottom: insets.bottom,
          borderTopLeftRadius: Radii.tile,
          borderTopRightRadius: Radii.tile,
          overflow: 'hidden',
          backgroundColor: colors.background,
          direction: rtl ? 'rtl' : 'ltr',
          transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }],
        }}
      >
        <Grabber />
        <RecipeChatPanel
          session={session}
          active={open}
          recipe={recipe}
          recipeTitle={recipeTitle}
          view={view}
          servings={servings}
          step={step}
          onClose={onClose}
        />
      </Animated.View>
    </View>
  );
}
