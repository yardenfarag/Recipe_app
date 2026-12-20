import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Image, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CookieMark } from '@/components/CookieMark';
import { Button } from '@/components/ui/Button';
import { Pressable } from '@/components/ui/Pressable';
import { Text, textDirectionStyle } from '@/components/ui/Text';
import { HAIRLINE, KitIcon, MIN_TOUCH, Radii, type IconName } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { ASSISTANT_NAME } from '@shared/constants/assistant';
import {
  answerLanguage,
  hasAnswer,
  hasWarnings,
  isolatedList,
  typedLength,
  type ChatMessage,
  type ChatWarnings,
} from '@shared/lib/recipeChat/conversation';
import { fixedText } from '@shared/lib/recipeChat/fixedTexts';
import { isEmergency, type ChatLanguage } from '@shared/lib/recipeChat/types';

const RTL_LANGUAGES: ReadonlySet<string> = new Set(['he', 'ar']);

/** Which way words written in any of the five languages read, whatever the app's language is. */
export function wordsDirection(text: string, appLanguage: ChatLanguage) {
  return textDirectionStyle(RTL_LANGUAGES.has(answerLanguage(text, appLanguage)));
}

/** Pinchat's side: the cookie, and words straight on the panel. */
function Says({ children }: { children: ReactNode }) {
  const { colors } = useThemePreference();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.primary,
        }}
      >
        <CookieMark size={18} color={colors.onPrimary} holeColor={colors.primary} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 12, paddingTop: 4 }}>{children}</View>
    </View>
  );
}

/** Three dots that take turns, while nothing has come back yet. Still when the phone asks for less motion. */
export function TypingDots({ still }: { still: boolean }) {
  const { colors } = useThemePreference();
  const beat = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.timing(beat, { toValue: 3, duration: 1200, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [beat, still]);

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
    >
      {[0, 1, 2].map((dot) => (
        <Animated.View
          key={dot}
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: colors.primary,
            opacity: still
              ? 0.7
              : beat.interpolate({
                  inputRange: [0, dot, dot + 0.5, dot + 1, 3],
                  outputRange: [0.3, 0.3, 1, 0.3, 0.3],
                  extrapolate: 'clamp',
                }),
          }}
        />
      ))}
    </View>
  );
}

/**
 * An answer typed out as it arrives (the server sends it a checked sentence at a time). `live` is false for an answer
 * that was already there when the panel opened: it is simply shown. With less motion asked for, or a screen reader
 * on, each sentence appears whole.
 */
function TypedText({
  text,
  live,
  still,
  appLanguage,
}: {
  text: string;
  live: boolean;
  still: boolean;
  appLanguage: ChatLanguage;
}) {
  const letters = useMemo(() => Array.from(text), [text]);
  const total = letters.length;
  const [shown, setShown] = useState(() => (live && !still ? 0 : total));
  const shownRef = useRef(shown);

  useEffect(() => {
    if (shownRef.current >= total) return;
    if (!live || still) {
      shownRef.current = total;
      setShown(total);
      return;
    }
    let frame = 0;
    let last = Date.now();
    const tick = () => {
      const time = Date.now();
      const next = typedLength(shownRef.current, total, time - last);
      last = time;
      if (next !== shownRef.current) {
        shownRef.current = next;
        setShown(next);
      }
      if (next < total) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [total, live, still]);

  const typing = shown < total;
  return (
    <Text variant="bodySmall" selectable testID="chat-answer-text" style={[{ lineHeight: 24 }, wordsDirection(text, appLanguage)]}>
      {typing ? letters.slice(0, shown).join('') : text}
    </Text>
  );
}

type CalloutTone = 'danger' | 'warning' | 'quiet';

function Callout({
  tone,
  icon,
  title,
  children,
  testID,
}: {
  tone: CalloutTone;
  icon: IconName;
  title?: string;
  children?: ReactNode;
  testID?: string;
}) {
  const { colors } = useThemePreference();
  const look: Record<CalloutTone, { bg: string; fg: string }> = {
    danger: { bg: colors.dangerSoft, fg: colors.danger },
    warning: { bg: colors.warningSoft, fg: colors.warning },
    quiet: { bg: colors.backgroundElement, fg: colors.text },
  };
  const { bg, fg } = look[tone];
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: Radii.inner,
        backgroundColor: bg,
      }}
    >
      <View style={{ paddingTop: 1 }}>
        <KitIcon icon={icon} size={18} color={fg} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {title ? (
          <Text variant="bodySmall" weight="semibold" color={fg}>
            {title}
          </Text>
        ) : null}
        {children}
      </View>
    </View>
  );
}

/** What the answer names that this cook avoids. Found by word lists on the server, not by the AI; shown above the answer. */
function Warnings({ warnings }: { warnings: ChatWarnings }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const allergies = [
    ...warnings.allergens.map((key) => t(`avoid.allergens.${key}`, { defaultValue: key })),
    ...warnings.allergyItems,
  ];
  return (
    <>
      {allergies.length > 0 ? (
        <Callout
          tone="danger"
          icon="alert-circle-outline"
          title={t('recipeChat.warnings.allergy', { foods: isolatedList(allergies) })}
          testID="chat-allergy-warning"
        >
          <Text variant="bodySmall">{t('recipeChat.warnings.allergyCheck')}</Text>
        </Callout>
      ) : null}
      {warnings.baby.length > 0 ? (
        <Callout tone="danger" icon="warning-outline" title={t('recipeChat.warnings.babyTitle')} testID="chat-baby-warning">
          {warnings.baby.map((food) => (
            <Text key={food} variant="bodySmall">
              {t(`recipeChat.warnings.baby.${food}`)}
            </Text>
          ))}
        </Callout>
      ) : null}
      {warnings.pets.length > 0 ? (
        <Callout tone="warning" icon="paw-outline" testID="chat-pet-warning">
          {warnings.pets.map((line) => (
            <Text key={line.pet} variant="bodySmall" weight="semibold" color={colors.warning}>
              {t(`pets.notFor.${line.pet}`, {
                foods: line.foods.map((food) => t(`pets.foods.${food}`, { defaultValue: food })).join(', '),
              })}
            </Text>
          ))}
          <Text variant="bodySmall">{t('recipeChat.warnings.petCheck')}</Text>
        </Callout>
      ) : null}
      {warnings.dislikes.length > 0 ? (
        <Callout tone="quiet" icon="alert-circle-outline" testID="chat-dislike-warning">
          <Text variant="bodySmall">{t('recipeChat.warnings.dislike', { foods: isolatedList(warnings.dislikes) })}</Text>
        </Callout>
      ) : null}
    </>
  );
}

/** A text people wrote, in the language of the question. Emergencies stand out; the rest read as a calm note. */
function FixedAnswer({ fixed }: { fixed: NonNullable<ChatMessage['fixed']> }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const text = fixedText(fixed.topic, fixed.language);
  const direction = textDirectionStyle(RTL_LANGUAGES.has(fixed.language));
  if (fixed.topic === 'off_topic' || fixed.topic === 'photo_not_cooking' || fixed.topic === 'photo_unclear') {
    return (
      <Text variant="bodySmall" selectable testID="chat-fixed" style={[{ lineHeight: 24 }, direction]}>
        {text}
      </Text>
    );
  }
  const emergency = isEmergency(fixed.topic);
  const label = emergency ? t('recipeChat.emergencyLabel') : t('recipeChat.fixedLabel');
  return (
    <View
      testID="chat-fixed"
      accessible
      accessibilityRole={emergency ? 'alert' : undefined}
      accessibilityLabel={`${label}. ${text}`}
      style={{
        gap: 6,
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderRadius: Radii.inner,
        borderWidth: emergency ? 1.5 : HAIRLINE,
        borderColor: emergency ? colors.danger : colors.border,
        backgroundColor: emergency ? colors.dangerSoft : colors.backgroundElement,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <KitIcon
          icon={emergency ? 'warning' : 'shield-checkmark-outline'}
          size={16}
          color={emergency ? colors.danger : colors.textSecondary}
        />
        <Text variant="caption" weight="bold" color={emergency ? colors.danger : colors.textSecondary} style={{ flex: 1 }}>
          {label}
        </Text>
      </View>
      <Text variant="bodySmall" weight={emergency ? 'medium' : 'regular'} selectable style={[{ lineHeight: 24 }, direction]}>
        {text}
      </Text>
    </View>
  );
}

function ToolButton({
  label,
  icon,
  pressed,
  dimmed,
  onPress,
  trackId,
}: {
  label: string;
  icon: IconName;
  /** A choice that is on (this thumb, the voice reading). Left out for a plain button. */
  pressed?: boolean;
  /** Looks unavailable but can still be pressed, to say why. */
  dimmed?: boolean;
  onPress: () => void;
  trackId: string;
}) {
  const { colors } = useThemePreference();
  return (
    <Pressable
      trackId={trackId}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={pressed === undefined ? undefined : { selected: pressed }}
      style={({ pressed: down }) => ({
        width: MIN_TOUCH,
        height: MIN_TOUCH,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: Radii.control,
        backgroundColor: pressed ? colors.primarySoft : down ? colors.backgroundElement : undefined,
        opacity: dimmed ? 0.45 : 1,
      })}
    >
      <KitIcon icon={icon} size={19} color={pressed ? colors.primaryText : colors.textSecondary} />
    </Pressable>
  );
}

export type AnswerTools = {
  speech: {
    speaking: boolean;
    /** Why it can't be read, when the phone has no voice for the answer's language. Pressing says so. */
    missingVoice: string | null;
    toggle: () => void;
  };
  onVote: (vote: 'up' | 'down') => void;
  onReport: () => void;
};

/** A short line under an answer's buttons: "Thanks", "Couldn't save your vote". */
export type TurnNote = { text: string; tone: 'muted' | 'danger' };

/** One question and what came back. */
export function ChatTurn({
  message,
  live,
  still,
  appLanguage,
  tools,
  note,
  onRetry,
}: {
  message: ChatMessage;
  /** Asked while this panel was open, so its answer is typed out. */
  live: boolean;
  /** Less motion was asked for, or a screen reader is on. */
  still: boolean;
  appLanguage: ChatLanguage;
  tools: AnswerTools;
  note: TurnNote | null;
  /** Left out when the question can't be asked again as it was (its photo is gone). */
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const name = ASSISTANT_NAME;
  const waiting = message.phase === 'waiting';
  const answered = message.phase === 'done' && hasAnswer(message);
  // A limit is not a failure of ours, so "this one didn't count" would only confuse.
  const free = message.problem !== 'daily_limit' && message.problem !== 'photo_limit';
  const canRetry =
    onRetry != null && free && message.problem !== 'not_enabled' && message.problem !== 'recipe_not_found';

  return (
    <View style={{ gap: 16 }} testID="chat-turn">
      <View style={{ alignItems: 'flex-end', gap: 6, paddingStart: 40 }}>
        {message.photo ? (
          message.photo.thumbnail ? (
            // A small copy kept with the conversation; the photo itself is never stored.
            <View
              style={{
                width: 132,
                height: 132,
                overflow: 'hidden',
                borderRadius: Radii.inner,
                borderBottomEndRadius: 8,
                borderWidth: HAIRLINE,
                borderColor: colors.border,
                backgroundColor: colors.backgroundElement,
              }}
            >
              <Image
                source={{ uri: message.photo.thumbnail }}
                accessibilityLabel={t('recipeChat.photoAlt')}
                resizeMode="cover"
                style={{ width: '100%', height: '100%' }}
              />
            </View>
          ) : (
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 4,
                borderRadius: Radii.pill,
                backgroundColor: colors.backgroundElement,
              }}
            >
              <Text variant="caption" weight="semibold" tone="muted">
                {t('recipeChat.photoOnly')}
              </Text>
            </View>
          )
        ) : null}
        {message.question ? (
          <View
            style={{
              maxWidth: '100%',
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderRadius: 22,
              borderBottomEndRadius: 8,
              backgroundColor: colors.primarySoft,
            }}
          >
            <Text variant="bodySmall" selectable style={[{ lineHeight: 23 }, wordsDirection(message.question, appLanguage)]}>
              {message.question}
            </Text>
          </View>
        ) : null}
      </View>

      <Says>
        {waiting ? (
          <View
            accessible
            accessibilityLabel={message.photo ? t('recipeChat.waitingPhoto') : t('recipeChat.waiting')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <Text variant="bodySmall" weight="semibold">
              {message.photo ? t('recipeChat.waitingPhoto') : t('recipeChat.waiting')}
            </Text>
            <TypingDots still={still} />
          </View>
        ) : null}
        {hasWarnings(message.warnings) ? <Warnings warnings={message.warnings} /> : null}
        {message.fixed ? <FixedAnswer fixed={message.fixed} /> : null}
        {message.text ? <TypedText text={message.text} live={live} still={still} appLanguage={appLanguage} /> : null}
        {message.doneness ? (
          <Callout tone="warning" icon="thermometer-outline" title={t('recipeChat.doneness.title')} testID="chat-doneness">
            {message.doneness.length > 0 ? (
              <>
                <Text variant="bodySmall">{t('recipeChat.doneness.body')}</Text>
                {message.doneness.map((food) => (
                  <View key={food} style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <Text variant="bodySmall" accessible={false} importantForAccessibility="no">
                      •
                    </Text>
                    <Text variant="bodySmall" style={{ flex: 1 }}>
                      {t(`recipeChat.doneness.${food}`)}
                    </Text>
                  </View>
                ))}
              </>
            ) : null}
          </Callout>
        ) : null}
        {message.phase === 'done' && message.cut ? (
          <Text variant="caption" tone="muted">
            {t('recipeChat.cut')}
          </Text>
        ) : null}

        {message.phase === 'failed' && message.problem ? (
          <View style={{ alignItems: 'flex-start', gap: 10 }} testID="chat-failed">
            <Text variant="bodySmall">
              {t(`recipeChat.problems.${message.problem}`, { name, defaultValue: t('recipeChat.problems.failed') })}
            </Text>
            {free ? (
              <Text variant="caption" tone="muted">
                {t('recipeChat.notCounted')}
              </Text>
            ) : null}
            {canRetry ? (
              <Button variant="outline" size="sm" icon="refresh-outline" trackId="recipe_chat.retry" onPress={onRetry}>
                {t('recipeChat.tryAgain')}
              </Button>
            ) : null}
          </View>
        ) : null}

        {answered ? (
          <View style={{ gap: 2, marginTop: -4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginStart: -12 }}>
              <ToolButton
                label={
                  tools.speech.missingVoice ??
                  (tools.speech.speaking ? t('recipeChat.stopReading') : t('recipeChat.readAloud'))
                }
                icon={tools.speech.speaking ? 'volume-mute-outline' : 'volume-high-outline'}
                pressed={tools.speech.missingVoice ? undefined : tools.speech.speaking}
                dimmed={tools.speech.missingVoice != null}
                onPress={tools.speech.toggle}
                trackId="recipe_chat.read_aloud"
              />
              {/* No ticket (a text people wrote, or an answer the server kept no record of): nothing to vote on or report. */}
              {message.ticket ? (
                <>
                  {/* One id for both thumbs: the tap log has the account, and a vote must not be traceable to a cook. */}
                  <ToolButton
                    label={t('recipeChat.voteUp')}
                    icon={message.vote === 'up' ? 'thumbs-up' : 'thumbs-up-outline'}
                    pressed={message.vote === 'up'}
                    onPress={() => tools.onVote('up')}
                    trackId="recipe_chat.vote"
                  />
                  <ToolButton
                    label={t('recipeChat.voteDown')}
                    icon={message.vote === 'down' ? 'thumbs-down' : 'thumbs-down-outline'}
                    pressed={message.vote === 'down'}
                    onPress={() => tools.onVote('down')}
                    trackId="recipe_chat.vote"
                  />
                  {message.text ? (
                    message.reported ? (
                      <Text variant="caption" weight="semibold" tone="muted" style={{ paddingStart: 8 }}>
                        {t('recipeChat.reported')}
                      </Text>
                    ) : (
                      <ToolButton
                        label={t('recipeChat.report')}
                        icon="flag-outline"
                        onPress={tools.onReport}
                        trackId="recipe_chat.report.open"
                      />
                    )
                  ) : null}
                </>
              ) : null}
            </View>
            {note ? (
              <Text variant="caption" weight="semibold" tone={note.tone} testID="chat-turn-note">
                {note.text}
              </Text>
            ) : null}
          </View>
        ) : null}
      </Says>
    </View>
  );
}
