import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { Pressable } from '@/components/ui/Pressable';

import { SheetModal } from '@/components/SheetModal';
import { TextInput } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { useAfterSheetDismiss, type AfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';

const COOK_NOTE_MAX = 160;

type CookedNoteModalProps = {
  visible: boolean;
  initialValue: string;
  onClose: () => void;
  onSave: (note: string) => void;
  /** "Add a photo of yours", when the recipe was just cooked. `whenGone` waits for this sheet to go. */
  onAddPhoto?: (whenGone: AfterSheetDismiss['run']) => void;
};

/** Optional one-line note after marking a recipe cooked. Empty is allowed. */
export function CookedNoteModal({
  visible,
  initialValue,
  onClose,
  onSave,
  onAddPhoto,
}: CookedNoteModalProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { textAlign } = useRtl();
  const [draft, setDraft] = useState(initialValue);
  const sheetGone = useAfterSheetDismiss();

  useEffect(() => {
    if (!visible) return;
    setDraft(initialValue);
  }, [visible, initialValue]);

  return (
    <SheetModal
      trackId="cooked_note.sheet"
      visible={visible}
      onClose={onClose}
      onDismiss={sheetGone.onDismiss}
      title={t('recipe.cookedNoteTitle')}
      showCloseButton={false}
      headerLeft={
        <Pressable trackId="cooked_note.skip" onPress={onClose} hitSlop={12} accessibilityRole="button">
          <Text style={{ color: colors.textSecondary }}>{t('common.notNow')}</Text>
        </Pressable>
      }
      headerRight={
        <Pressable trackId="cooked_note.save"
          onPress={() => {
            // The note lands on the recipe once the sheet has gone (iOS stall, PIN-207).
            const note = draft.trim();
            sheetGone.run(() => onSave(note));
            onClose();
          }}
          hitSlop={12}
          accessibilityRole="button"
        >
          <Text style={{ color: colors.primary, fontWeight: '700' }}>{t('common.save')}</Text>
        </Pressable>
      }
    >
      <View className="px-5 pb-6">
        <Text className="mb-3 text-sm leading-5" style={{ color: colors.textSecondary }}>
          {t('recipe.cookedNoteHint')}
        </Text>
        <TextInput
          value={draft}
          onChangeText={(value) => setDraft(value.slice(0, COOK_NOTE_MAX))}
          placeholder={t('recipe.cookedNotePlaceholder')}
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel={t('recipe.cookedNoteTitle')}
          maxLength={COOK_NOTE_MAX}
          className="min-h-[48px] rounded-2xl border px-4 py-3 text-base"
          style={{ borderColor: colors.border, color: colors.text, textAlign }}
        />
        {onAddPhoto ? (
          <Button
            variant="secondary"
            fullWidth
            icon="camera-outline"
            trackId="cooked_note.add_photo"
            onPress={() => {
              // A note typed first is kept.
              const note = draft.trim();
              if (note !== initialValue.trim()) sheetGone.run(() => onSave(note));
              onAddPhoto(sheetGone.run);
              onClose();
            }}
            style={{ marginTop: 16 }}
          >
            {t('recipe.cookPhoto.add')}
          </Button>
        ) : null}
      </View>
    </SheetModal>
  );
}
