import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { AskQuestions } from '@/components/ask/AskQuestions';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useThemePreference } from '@/hooks/useThemePreference';
import type { useAskPinch } from '@/hooks/useAskPinch';
import { ASK_FAILURE_KEYS, ASK_LEFT_IN_KEYS, ASK_REFUSED_KEYS, ASK_STEP_KEYS, ASK_STEPS, type AskStep, type AskStop } from '@shared/lib/askPinch';

type Flow = ReturnType<typeof useAskPinch>;

/** What Pinch is doing, as a checklist (PIN-211: no streaming in v1). */
function AskSteps({ step }: { step: AskStep }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const current = ASK_STEPS.indexOf(step);
  return (
    <View style={{ gap: 14 }} testID="ask-steps" accessibilityLiveRegion="polite">
      {ASK_STEPS.map((s, i) => (
        <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.backgroundElement }}
            accessible={false}
            importantForAccessibility="no"
          >
            {i < current ? (
              <Ionicons name="checkmark" size={16} color={colors.success} />
            ) : i === current ? (
              <ActivityIndicator size="small" color={colors.primaryText} />
            ) : (
              <Ionicons name="ellipse-outline" size={14} color={colors.textSecondary} />
            )}
          </View>
          <Text variant="body" tone={i > current ? 'muted' : 'default'} weight={i === current ? 'semibold' : undefined} style={{ flex: 1 }}>
            {t(ASK_STEP_KEYS[s])}
          </Text>
        </View>
      ))}
      <Text variant="caption" tone="muted">
        {t('ask.waitHint')}
      </Text>
    </View>
  );
}

/** Why the ask stopped, and the way on. */
function AskStopped({ stop, flow }: { stop: AskStop; flow: Flow }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const message = (key: string, danger = false, values?: Record<string, string>) => (
    <View style={danger ? { borderRadius: 16, backgroundColor: colors.dangerSoft, paddingHorizontal: 14, paddingVertical: 12 } : undefined}>
      <Text variant="body" accessibilityRole={danger ? 'alert' : undefined} style={danger ? { color: colors.danger } : undefined}>
        {t(key, values)}
      </Text>
    </View>
  );
  switch (stop.kind) {
    case 'refused':
      return (
        <View style={{ gap: 8 }} testID="ask-refused">
          {message(ASK_REFUSED_KEYS[stop.reason ?? ''] ?? 'ask.refusedNotFood', true)}
          <Text variant="caption" tone="muted">
            {t('ask.refusedFree')}
          </Text>
        </View>
      );
    // No Try again: the same words would be refused again.
    case 'cantLeaveOut':
      return (
        <View style={{ gap: 8 }} testID="ask-cant-leave-out">
          {message(ASK_LEFT_IN_KEYS[stop.problem], true, { items: stop.ingredients.join(', ') })}
          <Text variant="caption" tone="muted">
            {t('ask.refusedFree')}
          </Text>
        </View>
      );
    case 'link':
      return (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          {message('ask.link')}
          <Button trackId="ask.import.link" onPress={() => flow.importLink(stop.url)}>
            {t('ask.importLink')}
          </Button>
        </View>
      );
    case 'pasted':
      return (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          {message('ask.pasted')}
          <Button trackId="ask.import.text" onPress={() => void flow.importText()}>
            {t('ask.importText')}
          </Button>
        </View>
      );
    case 'credits':
      return (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          {message('ask.noCredits')}
          <Button trackId="ask.credits" onPress={() => router.push('/settings/credits')}>
            {t('ask.buyCredits')}
          </Button>
        </View>
      );
    case 'daily':
      return message('ask.dailyLimit');
    case 'notEnabled':
      return message('ask.notEnabled');
    case 'failed':
    case 'unsure':
      return (
        <View style={{ gap: 12, alignItems: 'flex-start' }}>
          {message(ASK_FAILURE_KEYS[stop.kind], true)}
          <Button trackId="ask.retry" variant="outline" onPress={flow.retry}>
            {t('ask.tryAgain')}
          </Button>
        </View>
      );
  }
}

/** The ask once it is sent: the wait, the questions, or where it stopped. Nothing while idle. */
export function AskFlow({ flow }: { flow: Flow }) {
  const { t } = useTranslation();
  const { state } = flow;
  if (state.phase === 'working') return <AskSteps step={state.step} />;
  if (state.phase === 'questions') {
    return (
      <View style={{ gap: 12 }}>
        <Text variant="bodySmall" tone="muted">
          {t('ask.questionsHint')}
        </Text>
        <AskQuestions questions={state.questions} skipLabel={t('ask.surprise')} onDone={flow.answer} />
      </View>
    );
  }
  if (state.phase === 'stopped') return <AskStopped stop={state.stop} flow={flow} />;
  return null;
}
