import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { TextInput } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, Radii } from '@/components/ui/tokens';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { MAX_ANSWER_LENGTH, type Clarification, type ClarifyingQuestion } from '@shared/lib/clarifyingQuestions';

export type AskQuestionsProps = {
  questions: ClarifyingQuestion[];
  /** "Surprise me" for Ask, "Just guess" for Guess (PIN-64), which can use this as it is. */
  skipLabel: string;
  /** The answers given, and whether any question was left without one (Skip, or the skip label). */
  onDone: (answers: Clarification[], skipped: boolean) => void;
};

/**
 * Pinch's short questions, one at a time (PIN-211), as on the web (web/components/ask/AskChat.tsx): chips,
 * "Other…" with its own words (the return key sends), Back, Skip, and the skip label that ends them early.
 */
export function AskQuestions({ questions, skipLabel, onDone }: AskQuestionsProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { textAlign, writingDirection } = useRtl();
  const type = useTypography();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(Clarification | null)[]>(() => questions.map(() => null));
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherText, setOtherText] = useState('');
  const question = questions[index];
  const chosen = answers[index];

  const given = (list: (Clarification | null)[]) => list.filter((a): a is Clarification => a !== null);

  const move = (next: (Clarification | null)[], to: number) => {
    setAnswers(next);
    setOtherOpen(false);
    setOtherText('');
    if (to >= questions.length) onDone(given(next), next.includes(null));
    else setIndex(to);
  };

  const choose = (answer: string, other: boolean) => {
    const next = [...answers];
    next[index] = { question: question.question, answer, other };
    move(next, index + 1);
  };

  const sendOther = () => {
    if (otherText.trim()) choose(otherText.trim(), true);
  };

  return (
    <View style={{ gap: 16 }} testID="ask-questions">
      <Text variant="label">{t('ask.questionOf', { current: index + 1, total: questions.length })}</Text>
      <Text variant="h2" accessibilityRole="header">
        {question.question}
      </Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {question.options.map((option) => (
          <Chip
            key={option}
            kind="radio"
            selected={chosen?.answer === option && !chosen.other}
            trackId="ask.question.option"
            accessibilityLabel={option}
            onPress={() => choose(option, false)}
          >
            {option}
          </Chip>
        ))}
        <Chip kind="radio" selected={otherOpen} trackId="ask.question.other" accessibilityLabel={t('ask.other')} onPress={() => setOtherOpen((open) => !open)}>
          {t('ask.other')}
        </Chip>
      </View>
      {otherOpen ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            autoFocus
            value={otherText}
            onChangeText={setOtherText}
            onSubmitEditing={sendOther}
            maxLength={MAX_ANSWER_LENGTH}
            placeholder={t('ask.otherPlaceholder')}
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel={t('ask.otherPlaceholder')}
            returnKeyType="send"
            style={[
              type.font('body', 'regular'),
              {
                flex: 1,
                minWidth: 0,
                height: 48,
                paddingHorizontal: 14,
                fontSize: 16,
                color: colors.text,
                textAlign,
                writingDirection,
                borderRadius: Radii.inner,
                borderWidth: HAIRLINE,
                borderColor: colors.border,
                backgroundColor: colors.surface,
              },
            ]}
          />
          <Button trackId="ask.question.other_send" onPress={sendOther} disabled={!otherText.trim()} accessibilityLabel={t('ask.continue')}>
            {t('ask.continue')}
          </Button>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        {index > 0 ? (
          <Button trackId="ask.question.back" variant="ghost" onPress={() => move(answers, index - 1)}>
            {t('ask.back')}
          </Button>
        ) : null}
        {index + 1 < questions.length ? (
          <Button trackId="ask.question.skip" variant="ghost" onPress={() => move(answers, index + 1)}>
            {t('ask.skipOne')}
          </Button>
        ) : null}
        <View style={{ flex: 1 }} />
        <Button trackId="ask.question.surprise" variant="secondary" onPress={() => onDone(given(answers), true)}>
          {skipLabel}
        </Button>
      </View>
    </View>
  );
}
