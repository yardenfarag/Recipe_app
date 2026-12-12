import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { CookieMark } from '@/components/CookieMark';
import { SheetModal } from '@/components/SheetModal';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useAfterSheetDismiss, type AfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useThemePreference } from '@/hooks/useThemePreference';
import { CRUMBS, FIRST_COOK, type Crumb } from '@shared/lib/firstCook';

type FirstCookSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** "A note for next time": opens the note once this sheet has gone. */
  onAddNote: () => void;
  /** "Add a photo of yours". Left out where there is nowhere to keep one. `whenGone` waits for this sheet to go. */
  onAddPhoto?: (whenGone: AfterSheetDismiss['run']) => void;
};

/** The celebration of the very first cook (PIN-193), shown once. The haptic played when the recipe was marked cooked. */
export function FirstCookSheet({ visible, onClose, onAddNote, onAddPhoto }: FirstCookSheetProps) {
  const { t } = useTranslation();
  const sheetGone = useAfterSheetDismiss();

  return (
    <SheetModal
      trackId="first_cook.sheet"
      visible={visible}
      onClose={onClose}
      onDismiss={sheetGone.onDismiss}
      title={t('recipe.firstCookTitle')}
    >
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, gap: 24 }}>
        <CrumbBurst />
        <Text variant="body" align="center">
          {t('recipe.firstCookBody')}
        </Text>
        <View style={{ gap: 8 }}>
          {onAddPhoto ? (
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              icon="camera-outline"
              trackId="first_cook.add_photo"
              onPress={() => {
                onAddPhoto(sheetGone.run);
                onClose();
              }}
            >
              {t('recipe.cookPhoto.add')}
            </Button>
          ) : null}
          <Button
            size="lg"
            fullWidth
            icon="create-outline"
            trackId="first_cook.add_note"
            onPress={() => {
              // iOS can't open a sheet while another is still going away.
              sheetGone.run(onAddNote);
              onClose();
            }}
          >
            {t('recipe.cookedNoteTitle')}
          </Button>
          <Button variant="ghost" size="lg" fullWidth trackId="first_cook.close" onPress={onClose}>
            {t('common.close')}
          </Button>
        </View>
      </ScrollView>
    </SheetModal>
  );
}

/** Mounted with the sheet, so it plays when the sheet opens. */
function CrumbBurst() {
  const { colors } = useThemePreference();
  const still = useReducedMotion();
  const ms = useSharedValue(still ? FIRST_COOK.total : 0);

  useEffect(() => {
    if (still) return;
    ms.value = withTiming(FIRST_COOK.total, { duration: FIRST_COOK.total, easing: Easing.linear });
  }, [still, ms]);

  const cookie = useAnimatedStyle(() => {
    const p = interpolate(ms.value, [0, FIRST_COOK.pop], [0, 1], Extrapolation.CLAMP);
    return { opacity: Math.min(1, p * 3), transform: [{ scale: interpolate(p, [0, 0.7, 1], [0.5, 1.12, 1]) }] };
  });

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: FIRST_COOK.stage, height: FIRST_COOK.stage, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}
    >
      {CRUMBS.map((crumb) => (
        <CrumbDot
          key={`${crumb.x},${crumb.y}`}
          crumb={crumb}
          ms={ms}
          color={crumb.tone === 'accent' ? colors.accent : colors.primary}
        />
      ))}
      <Animated.View style={cookie}>
        <CookieMark size={FIRST_COOK.cookie} color={colors.primary} holeColor={colors.onPrimary} />
      </Animated.View>
    </View>
  );
}

function CrumbDot({ crumb, ms, color }: { crumb: Crumb; ms: SharedValue<number>; color: string }) {
  const animated = useAnimatedStyle(() => {
    const p = interpolate(ms.value, [crumb.delay, crumb.delay + FIRST_COOK.crumb], [0, 1], Extrapolation.CLAMP);
    // Fast out of the cookie, then settling.
    const eased = 1 - (1 - p) * (1 - p) * (1 - p);
    return {
      opacity: Math.min(1, p * 4),
      transform: [{ translateX: crumb.x * eased }, { translateY: crumb.y * eased }],
    };
  });
  return (
    <Animated.View
      style={[
        { position: 'absolute', width: crumb.size, height: crumb.size, borderRadius: crumb.size / 2, backgroundColor: color },
        animated,
      ]}
    />
  );
}
