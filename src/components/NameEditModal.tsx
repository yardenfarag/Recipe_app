import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { SheetModal } from '@/components/SheetModal';
import { TextInput } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, Radii } from '@/components/ui/tokens';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { announce } from '@/lib/a11y';
import { logTap } from '@/lib/interactionLog';

interface NameEditModalProps {
  visible: boolean;
  title: string;
  initialValue: string;
  placeholder?: string;
  onClose: () => void;
  /** Why a name can't be used, or null. It shows under the field, and the sheet stays. */
  validate?: (name: string) => string | null;
  /** The new name, once the sheet has gone (iOS stall, PIN-207). Shows it and saves it; says so if that fails (PIN-199). */
  onSave: (name: string) => void;
  /** Extra content below the field (e.g. delete action). */
  footer?: ReactNode;
  /** Prefix for admin Activity log ids ('.cancel', '.save', '.submit'). */
  trackId?: string;
}

/** Page-sheet name editor used for renaming recipes (and similar flows). */
export function NameEditModal({
  visible,
  title,
  initialValue,
  placeholder,
  onClose,
  validate,
  onSave,
  footer,
  trackId = 'name_edit',
}: NameEditModalProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const type = useTypography();
  const [draft, setDraft] = useState(initialValue);
  const sheetGone = useAfterSheetDismiss();
  const done = useRef(false);
  useEffect(() => {
    if (visible) done.current = false;
  }, [visible]);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setDraft(initialValue);
    setError(null);
  }, [visible, initialValue]);

  function handleSave() {
    const name = draft.trim();
    const problem = name ? (validate?.(name) ?? null) : t('library.nameRequired');
    if (problem) {
      setError(problem);
      announce(problem);
      return;
    }
    // A second tap while the sheet slides away.
    if (done.current) return;
    done.current = true;
    sheetGone.run(() => onSave(name));
    onClose();
  }

  return (
    <SheetModal
      trackId={`${trackId}.sheet`}
      visible={visible}
      onClose={onClose}
      onDismiss={sheetGone.onDismiss}
      title={title}
      showCloseButton={false}
      headerLeft={
        <Button variant="ghost" size="sm" trackId={`${trackId}.cancel`} onPress={onClose}>
          {t('common.cancel')}
        </Button>
      }
      headerRight={
        <Button
          variant="secondary"
          size="sm"
          trackId={`${trackId}.save`}
          accessibilityLabel={t('common.save')}
          onPress={handleSave}
        >
          {t('common.save')}
        </Button>
      }
    >
      <View style={{ paddingHorizontal: 20, paddingTop: 20 }}>
        <TextInput
          style={[
            type.font('body', 'regular'),
            {
              minHeight: 52,
              fontSize: 16,
              paddingHorizontal: 16,
              borderRadius: Radii.inner,
              borderWidth: HAIRLINE,
              color: colors.text,
              borderColor: error ? colors.danger : focused ? colors.primary : colors.border,
              backgroundColor: colors.surface,
              textAlign: type.rtl ? 'right' : 'left',
            },
          ]}
          placeholder={placeholder ?? t('library.namePlaceholder')}
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel={title}
          value={draft}
          onChangeText={(text) => {
            setDraft(text);
            if (error) setError(null);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => {
            logTap(`${trackId}.submit`);
            handleSave();
          }}
        />
        {error ? (
          <Text variant="bodySmall" tone="danger" style={{ marginTop: 10 }}>
            {error}
          </Text>
        ) : null}
        {footer}
      </View>
    </SheetModal>
  );
}
