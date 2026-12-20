import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Keyboard,
  LayoutAnimation,
  Platform,
  ScrollView,
  View,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { ChatTurn, wordsDirection, type AnswerTools, type TurnNote } from '@/components/chat/ChatMessages';
import { CookieMark } from '@/components/CookieMark';
import { TextField, TextInput } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Skeleton, SkeletonGroup } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, KitIcon, MIN_TOUCH, Radii, type IconName } from '@/components/ui/tokens';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useReadAloud } from '@/hooks/useReadAloud';
import type { RecipeChatSession } from '@/hooks/useRecipeChat';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { announce } from '@/lib/a11y';
import { pickChatPhoto } from '@/lib/chat/chatPhoto';
import { askConfirm } from '@/lib/dialog';
import { haptics } from '@/lib/haptics';
import { LEGAL_URLS, openLegalUrl } from '@/lib/legal';
import type { PhotoSource } from '@/lib/photoPermission';
import { ASSISTANT_NAME } from '@shared/constants/assistant';
import { voiceAvailability } from '@shared/lib/readAloud';
import type { AskContext, ChatPhotoInput } from '@shared/lib/recipeChat/controller';
import {
  answerLanguage,
  canAddPhoto,
  hasWarnings,
  isBusy,
  isolatedList,
  leftNotice,
  nextChatReset,
  type ChatMessage,
} from '@shared/lib/recipeChat/conversation';
import { fixedText } from '@shared/lib/recipeChat/fixedTexts';
import {
  CHAT_COUNTER_FROM,
  CHAT_DAILY_PHOTOS,
  CHAT_DAILY_QUESTIONS,
  chatLanguageOf,
  isEmergency,
  MAX_CHAT_QUESTION_CHARS,
  MAX_CHAT_REPORT_NOTE_CHARS,
  type ChatLanguage,
  type RecipeRef,
} from '@shared/lib/recipeChat/types';

const GENERAL = ['recipeChat.general1', 'recipeChat.general2', 'recipeChat.general3'] as const;
/** How long "Thanks" or "Couldn't save your vote" stays under an answer. */
const TURN_NOTE_MS = 6000;

export type RecipeChatPanelProps = {
  session: RecipeChatSession;
  /** False while the panel is going away: the voice stops at once. */
  active: boolean;
  recipe: RecipeRef;
  recipeTitle: string;
  /** The language the recipe is shown in, when that is one the server can answer about. */
  view: ChatLanguage | null;
  /** The servings set on the page, when they differ from the recipe's own. */
  servings: number | null;
  /** Where cook mode is, when the panel was opened from it. */
  step: { current: number; total: number } | null;
  onClose: () => void;
};

/**
 * What was typed and not sent, per conversation, for as long as the conversation is held in memory. The panel goes
 * away when the sheet closes; a cook who closed it to look something up in the recipe finds the question still there.
 */
const drafts = new WeakMap<object, { text: string; photo: ChatPhotoInput | null }>();

/** "02:00", as this language writes a time of day. Null for a date that isn't one. */
function clockTime(at: Date, language: string): string | null {
  if (Number.isNaN(at.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit' }).format(at);
  } catch {
    return null;
  }
}

/**
 * How much of the panel the keyboard covers, on iOS. Measured on screen, because the panel sits in a page sheet or
 * over cook mode, where React Native's KeyboardAvoidingView (which trusts a view's place in its parent) comes up
 * short and leaves the box under the keyboard. Android resizes the window itself, as for every other sheet.
 */
function useKeyboardInset() {
  const frame = useRef<View>(null);
  const keyboardTop = useRef<number | null>(null);
  const applied = useRef(0);
  const [inset, setInset] = useState(0);

  const measure = useCallback((event?: KeyboardEvent) => {
    const apply = (next: number) => {
      const rounded = Math.max(0, Math.round(next));
      if (rounded === applied.current) return;
      applied.current = rounded;
      // Move with the keyboard, as it slides.
      if (event && event.duration > 10) {
        LayoutAnimation.configureNext({
          duration: event.duration,
          update: { duration: event.duration, type: LayoutAnimation.Types[event.easing] ?? 'keyboard' },
        });
      }
      setInset(rounded);
    };
    const top = keyboardTop.current;
    if (top == null) {
      apply(0);
      return;
    }
    const view = frame.current;
    if (!view || typeof view.measureInWindow !== 'function') return;
    view.measureInWindow((_x, y, _width, height) => {
      if (keyboardTop.current !== top || typeof y !== 'number' || typeof height !== 'number') return;
      apply(y + height - top);
    });
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const moved = Keyboard.addListener('keyboardWillChangeFrame', (event) => {
      const { screenY, height } = event.endCoordinates;
      // With "Prefer Cross-Fade Transitions" on, iOS reports the top as 0.
      keyboardTop.current = screenY > 0 ? screenY : height > 0 ? Dimensions.get('window').height - height : null;
      measure(event);
    });
    const hidden = Keyboard.addListener('keyboardWillHide', (event) => {
      keyboardTop.current = null;
      measure(event);
    });
    return () => {
      moved.remove();
      hidden.remove();
    };
  }, [measure]);

  return { frame, inset, onLayout: () => measure() };
}

/** Less motion was asked for, or a screen reader is on: answers appear a sentence at a time, nothing pulses. */
function useStill(): boolean {
  const [reduced, setReduced] = useState(false);
  const [reader, setReader] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => !cancelled && setReduced(on))
      .catch(() => undefined);
    void AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => !cancelled && setReader(on))
      .catch(() => undefined);
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    const screenReader = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => {
      cancelled = true;
      motion?.remove?.();
      screenReader?.remove?.();
    };
  }, []);
  return reduced || reader;
}

/** An answer as a screen reader hears it once it is whole: what it warns about first, as on screen. */
function spokenAnswer(message: ChatMessage, t: (key: string, options?: Record<string, unknown>) => string, skipFixed: boolean): string {
  const lines: string[] = [];
  const { warnings } = message;
  if (hasWarnings(warnings)) {
    const allergies = [...warnings.allergens.map((key) => t(`avoid.allergens.${key}`, { defaultValue: key })), ...warnings.allergyItems];
    if (allergies.length > 0) {
      lines.push(t('recipeChat.warnings.allergy', { foods: isolatedList(allergies) }), t('recipeChat.warnings.allergyCheck'));
    }
    if (warnings.baby.length > 0) {
      lines.push(t('recipeChat.warnings.babyTitle'), ...warnings.baby.map((food) => t(`recipeChat.warnings.baby.${food}`)));
    }
    for (const line of warnings.pets) {
      lines.push(t(`pets.notFor.${line.pet}`, { foods: line.foods.map((food) => t(`pets.foods.${food}`, { defaultValue: food })).join(', ') }));
    }
    if (warnings.dislikes.length > 0) lines.push(t('recipeChat.warnings.dislike', { foods: isolatedList(warnings.dislikes) }));
  }
  if (message.fixed && !skipFixed) lines.push(fixedText(message.fixed.topic, message.fixed.language));
  if (message.text) lines.push(message.text);
  if (message.doneness) lines.push(t('recipeChat.doneness.title'));
  if (message.cut) lines.push(t('recipeChat.cut'));
  return lines.join(' ');
}

/**
 * Pinchat (PIN-245, ADR 046): questions about the recipe on screen, answered as text. The inside of the panel, the
 * same in the sheet over the recipe's page and in the panel over cook mode (RecipeChat.tsx).
 *
 * In order, it shows: its outline while the kept conversation is read; "Before you ask", once per account on this
 * phone, before anything is sent to an AI; then the conversation, with questions to try while it is empty.
 */
export function RecipeChatPanel({ session, active, recipe, recipeTitle, view, servings, step, onClose }: RecipeChatPanelProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const type = useTypography();
  const { rtl, textAlign, writingDirection } = useRtl();
  const { language } = useLanguagePreference();
  const appLanguage = chatLanguageOf(language);
  const { chat, state } = session;
  const name = ASSISTANT_NAME;
  const keyboard = useKeyboardInset();
  const still = useStill();

  const context: AskContext = useMemo(
    () => ({ recipe, language: appLanguage, view, servings, step: step?.current ?? null }),
    // `recipe` is a new object on every render of the page; the conversation is already keyed by it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chat, appLanguage, view, servings, step?.current],
  );

  useEffect(() => {
    void chat.open(context);
    // Opening is what asks; a new step or servings count while it is open does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat]);

  // ── The box ─────────────────────────────────────────────────────────────────────────────────
  // It is not focused as the panel opens: the keyboard would rise over the questions to try.
  const [text, setText] = useState(() => drafts.get(chat)?.text ?? '');
  const [focused, setFocused] = useState(false);
  const [photo, setPhoto] = useState<ChatPhotoInput | null>(() => drafts.get(chat)?.photo ?? null);
  useEffect(() => {
    if (text || photo) drafts.set(chat, { text, photo });
    else drafts.delete(chat);
  }, [chat, text, photo]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  // Answers to questions asked from now on are typed out; older ones are simply there.
  const [openedAt] = useState(() => Date.now());

  const messages = state.messages;
  const busy = isBusy(messages);
  const length = Array.from(text.trim()).length;
  const tooLong = length > MAX_CHAT_QUESTION_CHARS;
  const counting = length >= CHAT_COUNTER_FROM;
  const photosAllowed = canAddPhoto(state.left);
  const canSend = !busy && !tooLong && !photoBusy && (text.trim().length > 0 || photo != null);

  // ── Keeping the newest words in view, unless the cook scrolled up to read ────────────────────
  const scroll = useRef<ScrollView>(null);
  const stick = useRef(true);
  const lastY = useRef(0);
  const toEnd = useCallback(() => {
    if (stick.current) scroll.current?.scrollToEnd({ animated: false });
  }, []);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    // Only the cook moving up lets go of the end: a block that arrives whole (an emergency text) makes the
    // conversation longer before this event for our own scroll arrives, which is not the cook scrolling away.
    const y = contentOffset.y;
    if (contentSize.height - y - layoutMeasurement.height < 96) stick.current = true;
    else if (y < lastY.current - 4) stick.current = false;
    lastY.current = y;
  }, []);

  const send = async (question: string) => {
    if (busy) return;
    const asked = question.trim();
    const sentPhoto = photo;
    if (!asked && !sentPhoto) return;
    setText('');
    setPhoto(null);
    setPhotoError(false);
    stick.current = true;
    haptics.tick();
    const outcome = await chat.ask(asked, sentPhoto, context);
    // Stopped before a word came: the question is back in the box, to change or send again.
    if (outcome === 'dropped') {
      setText((current) => current || asked);
      setPhoto((current) => current ?? sentPhoto);
    }
  };

  const pickPhoto = async (source: PhotoSource) => {
    setPhotoBusy(true);
    setPhotoError(false);
    try {
      const picked = await pickChatPhoto(source);
      if (picked === 'unreadable') {
        setPhotoError(true);
        announce(t('recipeChat.photoUnreadable'));
      } else if (picked) {
        setPhoto(picked);
      }
    } catch {
      // The camera or the library wouldn't open.
      setPhotoError(true);
      announce(t('recipeChat.photoUnreadable'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const choosePhoto = () => {
    if (!photosAllowed || busy || photoBusy) return;
    Keyboard.dismiss();
    Alert.alert(t('recipeChat.addPhoto'), undefined, [
      { text: t('recipeChat.takePhoto'), onPress: () => void pickPhoto('camera') },
      { text: t('recipeChat.choosePhoto'), onPress: () => void pickPhoto('library') },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  // ── A short line under one answer: thanks, a vote that wasn't saved, no voice ─────────────────
  const [turnNote, setTurnNote] = useState<({ id: string } & TurnNote) | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = useCallback((id: string, words: string, tone: TurnNote['tone']) => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
    setTurnNote({ id, text: words, tone });
    announce(words);
    if (tone === 'danger') haptics.error();
    noteTimer.current = setTimeout(() => setTurnNote(null), TURN_NOTE_MS);
  }, []);
  useEffect(
    () => () => {
      if (noteTimer.current) clearTimeout(noteTimer.current);
    },
    [],
  );

  // ── Reading an answer aloud ──────────────────────────────────────────────────────────────────
  const { voices, queue } = useReadAloud(active);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  useEffect(() => {
    if (!speakingId) return;
    const timer = setInterval(() => {
      if (!queue.isSpeaking()) setSpeakingId(null);
    }, 400);
    return () => clearInterval(timer);
  }, [speakingId, queue]);
  const speaking = active ? speakingId : null;

  const speechFor = (message: ChatMessage): AnswerTools['speech'] => {
    const words = [message.fixed ? fixedText(message.fixed.topic, message.fixed.language) : '', message.text].filter(Boolean).join(' ');
    const spoken = message.fixed?.language ?? answerLanguage(words, appLanguage);
    const voice = voiceAvailability(voices, spoken);
    const missingVoice = voice.status === 'missing' ? t('recipeChat.noVoice', { language: t(`languages.${spoken}`) }) : null;
    return {
      speaking: speaking === message.id,
      missingVoice,
      toggle: () => {
        if (missingVoice) {
          flash(message.id, missingVoice, 'muted');
          return;
        }
        if (speaking === message.id) {
          queue.stop();
          setSpeakingId(null);
          return;
        }
        queue.say(words, spoken, voice.status === 'ready' ? voice.voice : null);
        setSpeakingId(message.id);
      },
    };
  };

  // ── Votes, reports, starting over ────────────────────────────────────────────────────────────
  const [reportingId, setReportingId] = useState<string | null>(null);
  const reporting = reportingId ? (messages.find((message) => message.id === reportingId) ?? null) : null;

  const vote = async (message: ChatMessage, next: 'up' | 'down') => {
    if (message.vote === next) return;
    const first = message.vote == null;
    haptics.tick();
    const saved = await chat.vote(message.id, next);
    if (!saved) flash(message.id, t('recipeChat.voteFailed'), 'danger');
    else if (first) flash(message.id, t('recipeChat.voteThanks', { name }), 'muted');
  };

  const startOver = async () => {
    // The phone's own alert, as for every other "are you sure" in the app.
    const sure = await askConfirm({
      title: t('recipeChat.startOverTitle'),
      message: t('recipeChat.startOverBody'),
      confirmLabel: t('recipeChat.startOver'),
      destructive: true,
    });
    if (!sure) return;
    queue.stop();
    setSpeakingId(null);
    setReportingId(null);
    setTurnNote(null);
    await chat.startOver();
    stick.current = true;
  };

  // ── For a screen reader: what just happened, once ────────────────────────────────────────────
  const last = messages[messages.length - 1] ?? null;
  const said = useRef<{ id: string; phase: ChatMessage['phase']; emergency: boolean } | null>(null);
  useEffect(() => {
    if (!last || last.at < openedAt) return;
    const before = said.current?.id === last.id ? said.current : null;
    const emergency = last.fixed != null && isEmergency(last.fixed.topic);
    // An emergency is read the moment it arrives, not when the answer ends.
    if (emergency && !before?.emergency && last.fixed) {
      announce(`${t('recipeChat.emergencyLabel')}. ${fixedText(last.fixed.topic, last.fixed.language)}`);
    }
    if (before?.phase !== last.phase) {
      if (last.phase === 'waiting') {
        announce(last.photo ? t('recipeChat.waitingPhoto') : t('recipeChat.waiting'));
      } else if (last.phase === 'done') {
        const words = spokenAnswer(last, t, emergency);
        if (words) announce(words);
      } else if (last.phase === 'failed' && last.problem) {
        announce(t(`recipeChat.problems.${last.problem}`, { name, defaultValue: t('recipeChat.problems.failed') }));
      }
    }
    said.current = { id: last.id, phase: last.phase, emergency };
  }, [last, openedAt, t, name]);

  // ── What the line under the box says ─────────────────────────────────────────────────────────
  const left = leftNotice(state.left);
  const [now] = useState(() => Date.now());
  const resets = left?.kind === 'none' ? clockTime(state.resetsAt ? new Date(state.resetsAt) : nextChatReset(now), language) : null;
  const note: { tone: 'danger' | 'strong' | 'quiet'; text: string } = tooLong
    ? { tone: 'danger', text: t('recipeChat.tooLong', { max: MAX_CHAT_QUESTION_CHARS }) }
    : photoError
      ? { tone: 'danger', text: t('recipeChat.photoUnreadable') }
      : left?.kind === 'none'
        ? {
            tone: 'strong',
            text: resets
              ? t('recipeChat.noneLeft', { max: CHAT_DAILY_QUESTIONS, time: resets })
              : t('recipeChat.noneLeftNoTime', { max: CHAT_DAILY_QUESTIONS }),
          }
        : left?.kind === 'few'
          ? { tone: 'strong', text: t('recipeChat.left', { count: left.count }) }
          : !photosAllowed
            ? { tone: 'quiet', text: t('recipeChat.noPhotosLeft', { max: CHAT_DAILY_PHOTOS }) }
            : { tone: 'quiet', text: t('recipeChat.disclaimer', { name }) };

  const showNotice = state.ready && !state.noticeSeen && !state.blocked;
  const showChat = state.ready && state.noticeSeen && !state.blocked;
  const suggestions = state.suggestions && state.suggestions.length > 0 ? state.suggestions : GENERAL.map((key) => t(key));
  const description = step ? `${t('recipeChat.onStep', step)} · ${recipeTitle}` : recipeTitle;
  const direction = rtl ? ('rtl' as const) : ('ltr' as const);

  const header = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 12,
        borderBottomWidth: HAIRLINE,
        borderBottomColor: colors.border,
      }}
    >
      <IconButton
        variant="tile"
        icon="close"
        iconSize={20}
        label={t('recipeChat.close', { name })}
        trackId="recipe_chat.close"
        onPress={onClose}
      />
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.primary,
        }}
      >
        <CookieMark size={22} color={colors.onPrimary} holeColor={colors.primary} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="h3" numberOfLines={1} accessibilityLabel={t('recipeChat.panelLabel', { name })}>
          {name}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {description}
        </Text>
      </View>
      {showChat && messages.length > 0 && !reporting ? (
        <IconButton
          icon="refresh-outline"
          label={t('recipeChat.startOver')}
          trackId="recipe_chat.start_over"
          onPress={() => void startOver()}
        />
      ) : null}
    </View>
  );

  const noticeRow = (icon: IconName, words: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ paddingTop: 2 }}>
        <KitIcon icon={icon} size={20} color={colors.primaryText} />
      </View>
      <Text variant="bodySmall" style={{ flex: 1, lineHeight: 24 }}>
        {words}
      </Text>
    </View>
  );

  let body: ReactNode;
  let footer: ReactNode = null;

  if (reporting) {
    body = (
      <ReportForm
        key={reporting.id}
        canIncludePhoto={reporting.photo != null && chat.hasPhotoFor(reporting.id)}
        onCancel={() => setReportingId(null)}
        onSend={(input) => chat.report(reporting.id, input)}
        onSent={() => {
          setReportingId(null);
          flash(reporting.id, t('recipeChat.reportSent'), 'muted');
        }}
      />
    );
  } else if (!state.ready) {
    body = (
      <SkeletonGroup label={t('a11y.loading')} style={{ flex: 1, padding: 20 }}>
        <View style={{ gap: 16 }}>
          <Skeleton height={40} width="66%" radius={22} style={{ alignSelf: 'flex-end' }} />
          <Skeleton height={96} width="100%" radius={16} />
          <Skeleton height={40} width="50%" radius={22} style={{ alignSelf: 'flex-end' }} />
        </View>
      </SkeletonGroup>
    );
  } else if (state.blocked) {
    body = (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }} testID="chat-blocked">
        <Text variant="bodySmall" tone="muted" align="center" style={{ lineHeight: 24 }}>
          {t(`recipeChat.problems.${state.blocked}`, { name })}
        </Text>
      </View>
    );
  } else if (showNotice) {
    body = (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, gap: 20 }} testID="chat-notice">
        <Text variant="h2">{t('recipeChat.noticeTitle')}</Text>
        <View style={{ gap: 16 }}>
          {noticeRow('cloud-upload-outline', t('recipeChat.noticeSent'))}
          {noticeRow('lock-closed-outline', t('recipeChat.noticeKept'))}
          {noticeRow('warning-outline', t('recipeChat.noticeWrong', { name }))}
        </View>
        <Button variant="link" trackId="recipe_chat.notice.privacy" onPress={() => void openLegalUrl(LEGAL_URLS.privacy).catch(() => undefined)}>
          {t('settings.privacyPolicy')}
        </Button>
      </ScrollView>
    );
    footer = (
      <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, borderTopWidth: HAIRLINE, borderTopColor: colors.border }}>
        <Button size="lg" fullWidth trackId="recipe_chat.notice.accept" onPress={() => void chat.acceptNotice(context)}>
          {t('recipeChat.noticeAccept')}
        </Button>
      </View>
    );
  } else {
    body = (
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: messages.length === 0 ? 'flex-end' : 'flex-start',
          paddingHorizontal: 20,
          paddingTop: 20,
          paddingBottom: 16,
          gap: 24,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        onScroll={onScroll}
        scrollEventThrottle={32}
        onContentSizeChange={toEnd}
        onLayout={toEnd}
      >
        {messages.length === 0 ? (
          <View style={{ gap: 20 }} testID="chat-empty">
            <View style={{ gap: 8 }}>
              <Text variant="h2">{t('recipeChat.greetingTitle')}</Text>
              <Text variant="bodySmall" tone="muted" style={{ lineHeight: 23 }}>
                {t('recipeChat.greetingBody')}
              </Text>
            </View>
            <View accessibilityLabel={t('recipeChat.suggestionsLabel')} style={{ alignItems: 'flex-start', gap: 8 }}>
              {suggestions.map((suggestion) => (
                <Pressable
                  key={suggestion}
                  trackId="recipe_chat.suggestion"
                  testID="chat-suggestion"
                  accessibilityRole="button"
                  onPress={() => void send(suggestion)}
                  style={({ pressed }) => ({
                    maxWidth: '100%',
                    minHeight: MIN_TOUCH,
                    justifyContent: 'center',
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    borderRadius: Radii.inner,
                    borderWidth: HAIRLINE,
                    borderColor: colors.border,
                    backgroundColor: pressed ? colors.backgroundElement : colors.surface,
                  })}
                >
                  <Text variant="bodySmall" weight="semibold" style={wordsDirection(suggestion, appLanguage)}>
                    {suggestion}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text variant="caption" tone="muted">
              {t('recipeChat.keptNote')}
            </Text>
          </View>
        ) : (
          messages.map((message) => (
            <ChatTurn
              key={message.id}
              message={message}
              live={message.at >= openedAt}
              still={still}
              appLanguage={appLanguage}
              tools={{
                speech: speechFor(message),
                onVote: (next) => void vote(message, next),
                onReport: () => {
                  Keyboard.dismiss();
                  setReportingId(message.id);
                },
              }}
              note={turnNote?.id === message.id ? turnNote : null}
              onRetry={message.photo && !chat.hasPhotoFor(message.id) ? undefined : () => void chat.retry(message.id, context)}
            />
          ))
        )}
      </ScrollView>
    );

    const photoLabel = photosAllowed ? t('recipeChat.addPhoto') : t('recipeChat.noPhotosLeft', { max: CHAT_DAILY_PHOTOS });
    const photoOff = !photosAllowed || busy;
    footer = (
      <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10, gap: 6 }}>
        <View
          style={{
            borderRadius: 24,
            borderWidth: tooLong || focused ? 1.5 : HAIRLINE,
            borderColor: tooLong ? colors.danger : focused ? colors.primary : colors.border,
            backgroundColor: colors.surface,
          }}
        >
          {photo ? (
            <View style={{ alignSelf: 'flex-start', marginStart: 12, marginTop: 12 }} testID="chat-photo-preview">
              <Image
                source={{ uri: photo.thumbnail ?? undefined }}
                accessibilityLabel={t('recipeChat.photoAlt')}
                resizeMode="cover"
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: Radii.inner,
                  borderWidth: HAIRLINE,
                  borderColor: colors.border,
                  backgroundColor: colors.backgroundElement,
                }}
              />
              <Pressable
                trackId="recipe_chat.photo.remove"
                accessibilityRole="button"
                accessibilityLabel={t('recipeChat.removePhoto')}
                hitSlop={10}
                onPress={() => setPhoto(null)}
                style={{
                  position: 'absolute',
                  top: -8,
                  end: -8,
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: HAIRLINE,
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                }}
              >
                <KitIcon icon="close" size={14} color={colors.text} />
              </Pressable>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, padding: 6 }}>
            <Pressable
              trackId="recipe_chat.photo.add"
              accessibilityRole="button"
              accessibilityLabel={photoLabel}
              accessibilityState={{ disabled: photoOff, busy: photoBusy }}
              onPress={choosePhoto}
              style={({ pressed }) => ({
                width: MIN_TOUCH,
                height: MIN_TOUCH,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: MIN_TOUCH / 2,
                backgroundColor: pressed && !photoOff ? colors.backgroundElement : undefined,
                opacity: photoOff ? 0.45 : 1,
              })}
            >
              {photoBusy ? (
                <ActivityIndicator size="small" color={colors.textSecondary} />
              ) : (
                <KitIcon icon="camera-outline" size={22} color={colors.textSecondary} />
              )}
            </Pressable>
            <TextInput
              value={text}
              onChangeText={setText}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              multiline
              accessibilityLabel={t('recipeChat.inputLabel', { name })}
              accessibilityHint={note.text}
              placeholder={t('recipeChat.placeholder')}
              placeholderTextColor={colors.textSecondary}
              testID="chat-input"
              style={[
                type.font('body', 'regular'),
                {
                  flex: 1,
                  minWidth: 0,
                  minHeight: MIN_TOUCH,
                  maxHeight: 132,
                  paddingHorizontal: 4,
                  paddingTop: 11,
                  paddingBottom: 11,
                  fontSize: 16,
                  lineHeight: 22,
                  color: colors.text,
                  textAlign,
                  writingDirection,
                },
              ]}
            />
            {busy ? (
              <Button
                variant="secondary"
                size="sm"
                trackId="recipe_chat.stop"
                accessibilityLabel={t('recipeChat.stop')}
                onPress={() => chat.stop()}
                style={{ width: MIN_TOUCH, minHeight: MIN_TOUCH, paddingHorizontal: 0, borderRadius: MIN_TOUCH / 2 }}
              >
                <KitIcon icon="stop" size={16} color={colors.primaryText} />
              </Button>
            ) : (
              <Button
                size="sm"
                trackId="recipe_chat.send"
                accessibilityLabel={t('recipeChat.send')}
                disabled={!canSend}
                onPress={() => void send(text)}
                style={{ width: MIN_TOUCH, minHeight: MIN_TOUCH, paddingHorizontal: 0, borderRadius: MIN_TOUCH / 2 }}
              >
                <KitIcon icon="arrow-up" size={20} color={colors.onPrimary} />
              </Button>
            )}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingHorizontal: 12 }}>
          <Text
            variant="caption"
            testID="chat-note"
            weight={note.tone === 'quiet' ? 'regular' : 'semibold'}
            tone={note.tone === 'danger' ? 'danger' : note.tone === 'strong' ? 'default' : 'muted'}
            accessibilityLiveRegion={note.tone === 'quiet' ? 'none' : 'polite'}
            style={{ flex: 1, minWidth: 0 }}
          >
            {note.text}
          </Text>
          {counting ? (
            <Text
              variant="caption"
              weight={tooLong ? 'semibold' : 'regular'}
              tone={tooLong ? 'danger' : 'muted'}
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {t('recipeChat.counter', { count: length, max: MAX_CHAT_QUESTION_CHARS })}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View
      ref={keyboard.frame}
      onLayout={keyboard.onLayout}
      testID="recipe-chat"
      style={{ flex: 1, direction, paddingBottom: keyboard.inset }}
    >
      {header}
      {body}
      {footer}
    </View>
  );
}

/**
 * "Report this answer": says what is sent before anything is (this question and this answer, nothing else), and the
 * photo goes only when its box is ticked. Shown in the panel in place of the conversation, so no window opens over
 * a window.
 */
function ReportForm({
  canIncludePhoto,
  onCancel,
  onSend,
  onSent,
}: {
  canIncludePhoto: boolean;
  onCancel: () => void;
  onSend: (input: { note: string; includePhoto: boolean }) => Promise<boolean>;
  onSent: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const [note, setNote] = useState('');
  const [includePhoto, setIncludePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const sent = await onSend({ note, includePhoto: canIncludePhoto && includePhoto });
    setBusy(false);
    if (!sent) {
      setFailed(true);
      announce(t('recipeChat.reportFailed'));
      return;
    }
    onSent();
  };

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 20, gap: 16 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      testID="chat-report"
    >
      <View style={{ gap: 8 }}>
        <Text variant="h2">{t('recipeChat.report')}</Text>
        <Text variant="bodySmall" tone="muted" style={{ lineHeight: 23 }}>
          {t('recipeChat.reportBody')}
        </Text>
      </View>
      {failed ? (
        <View style={{ paddingHorizontal: 14, paddingVertical: 12, borderRadius: Radii.inner, backgroundColor: colors.dangerSoft }}>
          <Text variant="bodySmall" weight="semibold" tone="danger">
            {t('recipeChat.reportFailed')}
          </Text>
        </View>
      ) : null}
      <TextField
        label={t('recipeChat.reportNoteLabel')}
        value={note}
        onChangeText={setNote}
        maxLength={MAX_CHAT_REPORT_NOTE_CHARS}
        placeholder={t('recipeChat.reportNotePlaceholder')}
        multiline
        editable={!busy}
      />
      {canIncludePhoto ? (
        <Pressable
          trackId="recipe_chat.report.include_photo"
          accessibilityRole="checkbox"
          accessibilityState={{ checked: includePhoto }}
          accessibilityLabel={t('recipeChat.reportPhoto')}
          accessibilityHint={t('recipeChat.reportPhotoHint')}
          onPress={() => setIncludePhoto((on) => !on)}
          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: MIN_TOUCH }}
        >
          <KitIcon
            icon={includePhoto ? 'checkbox' : 'square-outline'}
            size={24}
            color={includePhoto ? colors.primaryText : colors.textSecondary}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="bodySmall" weight="semibold">
              {t('recipeChat.reportPhoto')}
            </Text>
            <Text variant="caption" tone="muted">
              {t('recipeChat.reportPhotoHint')}
            </Text>
          </View>
        </Pressable>
      ) : null}
      <View style={{ gap: 4 }}>
        <Button size="lg" fullWidth busy={busy} trackId="recipe_chat.report.send" onPress={() => void send()}>
          {t('recipeChat.reportSend')}
        </Button>
        <Button variant="ghost" fullWidth disabled={busy} trackId="recipe_chat.report.cancel" onPress={onCancel}>
          {t('common.cancel')}
        </Button>
      </View>
    </ScrollView>
  );
}
