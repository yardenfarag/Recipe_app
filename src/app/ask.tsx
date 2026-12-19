import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { AskFlow } from '@/components/ask/AskFlow';
import { Screen } from '@/components/Screen';
import { TextInput } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { HAIRLINE, Radii } from '@/components/ui/tokens';
import { FormContentWidth } from '@/constants/theme';
import { useAskPinch, useAskPinchVisible } from '@/hooks/useAskPinch';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { ASK_COUNTER_FROM, MAX_ASK_CHARS } from '@shared/lib/askPinch';

/**
 * Ask Pinch (PIN-65): type what you want, and Pinch writes the recipe from the best-loved versions on the web. Opened
 * from the Add tab. The steps, questions and stops are in AskFlow; the recipe opens saved, as a Snap's does.
 */
export default function AskScreen() {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { textAlign, writingDirection } = useRtl();
  const type = useTypography();
  const { isMediumUp } = useBreakpoint();
  const visible = useAskPinchVisible();
  const flow = useAskPinch();
  const [text, setText] = useState('');
  const length = Array.from(text).length;
  const tooLong = length > MAX_ASK_CHARS;
  const busy = flow.state.phase === 'working';
  const editing = flow.state.phase === 'idle' || flow.state.phase === 'stopped';

  return (
    <Screen edges={['left', 'right', 'bottom']} dense>
      <ScrollView
        contentContainerStyle={[
          { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32, gap: 16 },
          isMediumUp ? { maxWidth: FormContentWidth, width: '100%', alignSelf: 'center' } : null,
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <PageHeader title={t('ask.title')} subtitle={t('ask.subtitle')} style={{ paddingBottom: 4 }} />
        {!visible ? (
          <Text variant="body">{t('ask.notEnabled')}</Text>
        ) : (
          <Tile style={{ gap: 16 }} testID="ask-panel">
            {editing ? (
              <View style={{ gap: 10 }}>
                <Text variant="bodySmall" weight="semibold">
                  {t('ask.label')}
                </Text>
                <TextInput
                  value={text}
                  onChangeText={setText}
                  placeholder={t('ask.placeholder')}
                  placeholderTextColor={colors.textSecondary}
                  accessibilityLabel={t('ask.label')}
                  multiline
                  submitBehavior="blurAndSubmit"
                  returnKeyType="send"
                  onSubmitEditing={() => {
                    if (!tooLong && text.trim()) flow.start(text);
                  }}
                  style={[
                    type.font('body', 'regular'),
                    {
                      minHeight: 96,
                      paddingHorizontal: 14,
                      paddingTop: 12,
                      paddingBottom: 12,
                      fontSize: 16,
                      color: colors.text,
                      textAlign,
                      writingDirection,
                      textAlignVertical: 'top',
                      borderRadius: Radii.inner,
                      borderWidth: HAIRLINE,
                      borderColor: tooLong ? colors.danger : colors.border,
                      backgroundColor: colors.surface,
                    },
                  ]}
                />
                <Text variant="caption" tone={tooLong ? 'danger' : 'muted'} accessibilityLiveRegion="polite">
                  {length >= ASK_COUNTER_FROM
                    ? tooLong
                      ? t('ask.tooLong', { max: MAX_ASK_CHARS })
                      : t('ask.counter', { count: length, max: MAX_ASK_CHARS })
                    : t('ask.free')}
                </Text>
                {tooLong ? (
                  <Button trackId="ask.panel.import_long" variant="secondary" fullWidth disabled={busy} onPress={() => flow.importLong(text)}>
                    {t('ask.importText')}
                  </Button>
                ) : null}
                <Button
                  trackId="ask.panel.start"
                  size="lg"
                  fullWidth
                  disabled={!text.trim() || tooLong || busy}
                  onPress={() => flow.start(text)}
                >
                  {t('ask.submit')}
                </Button>
              </View>
            ) : null}
            <AskFlow flow={flow} />
          </Tile>
        )}
      </ScrollView>
    </Screen>
  );
}
