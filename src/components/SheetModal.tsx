import { type ReactNode } from 'react';
import { Modal, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { MIN_TOUCH } from '@/components/ui/tokens';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';

type SheetModalProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Optional trailing header control (e.g. Save). */
  headerRight?: ReactNode;
  /** Optional footer pinned below scroll content. */
  footer?: ReactNode;
  /** When false, hide the default close button (use Cancel text in headerRight/left). */
  showCloseButton?: boolean;
  /** Replace the default close control on the left. */
  headerLeft?: ReactNode;
  /** Tap-log id prefix; logs `<trackId>.close`. */
  trackId?: string;
  /** Called once the modal is really on screen (the `Modal`'s own `onShow`). */
  onShow?: () => void;
  /**
   * iOS: called once the native sheet has finished going away (the `Modal`'s own `onDismiss`). A sheet that changes
   * the screen behind it as it closes passes `useAfterSheetDismiss().onDismiss` here (PIN-207).
   */
  onDismiss?: () => void;
};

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
 * A sheet for longer content (a picker, a form), Night Market style (PIN-177): the page colour, 28 corners at the
 * top, a grabber, the title in Space Grotesk, flat. The system page sheet: iOS draws its own corners; Android fills
 * the window.
 */
export function SheetModal({
  visible,
  onClose,
  title,
  children,
  headerRight,
  footer,
  showCloseButton = true,
  headerLeft,
  trackId = 'sheet_modal',
  onShow,
  onDismiss,
}: SheetModalProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { rtl } = useRtl();
  const dirStyle = { direction: rtl ? ('rtl' as const) : ('ltr' as const) };

  const header = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 8,
        minHeight: MIN_TOUCH + 18,
      }}
    >
      {headerLeft != null ? (
        headerLeft
      ) : showCloseButton ? (
        <IconButton
          variant="tile"
          icon="close"
          label={t('common.close')}
          trackId={`${trackId}.close`}
          onPress={onClose}
          iconSize={20}
        />
      ) : (
        <View style={{ width: MIN_TOUCH }} />
      )}
      <Text variant="h3" align="center" numberOfLines={2} style={{ flex: 1, paddingHorizontal: 4 }}>
        {title}
      </Text>
      {headerRight != null ? headerRight : <View style={{ width: MIN_TOUCH }} />}
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      onShow={onShow}
      onDismiss={onDismiss}
    >
      <SafeAreaView
        style={{ flex: 1, backgroundColor: colors.background, ...dirStyle }}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
      >
        <Grabber />
        {header}
        <View style={{ flex: 1 }}>{children}</View>
        {footer}
      </SafeAreaView>
    </Modal>
  );
}
