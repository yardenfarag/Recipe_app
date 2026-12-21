/**
 * A Pinchat conversation as the panel shows it (PIN-245, ADR 046), and how each server event changes it. Pure: the
 * apps hold the state, this says what it becomes.
 */
import type { ChatRefusal } from './api';
import {
  type AnswerOutcome,
  type BabyFood,
  type ChatEvent,
  type ChatLanguage,
  type ChatLeft,
  CHAT_LEFT_NOTICE_FROM,
  type ChatWarningEvent,
  type DonenessFood,
  type FixedText,
  MAX_CHAT_HISTORY_TURNS,
} from './types';

/** What an answer warns about, gathered from every warning event of that answer. */
export type ChatWarnings = {
  allergens: string[];
  /** The cook's own typed allergies, as they typed them. */
  allergyItems: string[];
  dislikes: string[];
  pets: { pet: 'dog' | 'cat'; foods: string[] }[];
  baby: BabyFood[];
};

export const NO_WARNINGS: ChatWarnings = { allergens: [], allergyItems: [], dislikes: [], pets: [], baby: [] };

/** Names in a sentence of another direction (a Hebrew allergy in an English line), each kept whole. */
export function isolatedList(names: readonly string[]): string {
  return names.map((name) => `\u2068${name}\u2069`).join(', ');
}

export function hasWarnings(warnings: ChatWarnings): boolean {
  return warnings.allergens.length + warnings.allergyItems.length + warnings.dislikes.length + warnings.pets.length + warnings.baby.length > 0;
}

/** Why a question has no answer. Each has its own line in the panel (`recipeChat.problems.*`). */
export type ChatProblem = ChatRefusal | 'photo_check_failed';

export type ChatMessage = {
  id: string;
  /** When it was asked. A message is dropped from the device 24 hours later. */
  at: number;
  question: string;
  /** A photo went with the question. `thumbnail` is a small copy kept with the conversation; the photo itself is not. */
  photo: { thumbnail: string | null } | null;
  /** The cook-mode step it was asked on, from 1. */
  step: number | null;
  /** `waiting`: nothing back yet. `answering`: sentences are arriving. */
  phase: 'waiting' | 'answering' | 'done' | 'failed';
  /** The AI's answer so far. */
  text: string;
  warnings: ChatWarnings;
  /** The "a photo can't show it's safe" note. */
  doneness: DonenessFood[] | null;
  /** A text we wrote, in place of (or before) an AI answer. */
  fixed: { topic: FixedText; language: ChatLanguage } | null;
  outcome: AnswerOutcome | null;
  /** Ended early: the connection dropped, the cook pressed Stop, or the server cut it. */
  cut: boolean;
  problem: ChatProblem | null;
  /** Lets the cook vote on or report this answer. */
  ticket: string | null;
  vote: 'up' | 'down' | null;
  reported: boolean;
};

export function newChatMessage(input: { id: string; at: number; question: string; thumbnail: string | null; hasPhoto: boolean; step: number | null }): ChatMessage {
  return {
    id: input.id,
    at: input.at,
    question: input.question,
    photo: input.hasPhoto ? { thumbnail: input.thumbnail } : null,
    step: input.step,
    phase: 'waiting',
    text: '',
    warnings: NO_WARNINGS,
    doneness: null,
    fixed: null,
    outcome: null,
    cut: false,
    problem: null,
    ticket: null,
    vote: null,
    reported: false,
  };
}

const merged = <T>(a: readonly T[], b: readonly T[]): T[] => [...new Set([...a, ...b])];

function withWarning(warnings: ChatWarnings, event: ChatWarningEvent): ChatWarnings {
  switch (event.kind) {
    case 'avoid':
      return {
        ...warnings,
        allergens: merged(warnings.allergens, event.allergens),
        allergyItems: merged(warnings.allergyItems, event.items),
        dislikes: merged(warnings.dislikes, event.dislikes),
      };
    case 'pet': {
      const before = warnings.pets.find((line) => line.pet === event.pet);
      const line = { pet: event.pet, foods: merged(before?.foods ?? [], event.foods) };
      return { ...warnings, pets: [...warnings.pets.filter((other) => other.pet !== event.pet), line] };
    }
    case 'baby':
      return { ...warnings, baby: merged(warnings.baby, event.foods) };
  }
}

/** The message after one event from the server. */
export function withChatEvent(message: ChatMessage, event: ChatEvent): ChatMessage {
  switch (event.type) {
    case 'text':
      return { ...message, phase: 'answering', text: message.text + event.text };
    case 'warning':
      return { ...message, warnings: withWarning(message.warnings, event) };
    case 'note':
      return { ...message, doneness: merged(message.doneness ?? [], event.foods) };
    case 'fixed':
      return { ...message, phase: 'answering', fixed: { topic: event.topic, language: event.language } };
    case 'done':
      return { ...message, phase: 'done', outcome: event.outcome, cut: event.cut, ticket: event.ticket, text: message.text.trimEnd() };
    case 'error':
      // What was already said stays; with nothing said, the question failed.
      return hasAnswer(message)
        ? { ...message, phase: 'done', cut: message.text.trim().length > 0, text: message.text.trimEnd() }
        : { ...message, phase: 'failed', problem: event.code === 'photo_check_failed' ? 'photo_check_failed' : 'failed' };
  }
}

export function hasAnswer(message: ChatMessage): boolean {
  return message.text.trim().length > 0 || message.fixed !== null;
}

/**
 * The stream ended (or was stopped) without `done` or `error`. An answer that had started stays, marked as cut short;
 * a question with nothing back failed, or goes away when the cook stopped it themself (`stopped`).
 */
export function withStreamEnded(message: ChatMessage, problem: ChatProblem | null): ChatMessage | null {
  if (message.phase === 'done' || message.phase === 'failed') return message;
  // A text we wrote arrives whole, so it is never "cut": only words from the model can stop midway.
  if (hasAnswer(message)) return { ...message, phase: 'done', cut: message.text.trim().length > 0, text: message.text.trimEnd() };
  return problem ? { ...message, phase: 'failed', problem } : null;
}

/** Whether a question is still on its way: the box is busy and Stop is offered. */
export function isBusy(messages: readonly ChatMessage[]): boolean {
  const last = messages[messages.length - 1];
  return last != null && (last.phase === 'waiting' || last.phase === 'answering');
}

/**
 * What the server gets as "the conversation so far": the last answered questions, oldest first. Fixed safety texts
 * and failed questions are left out, and so are photos, which are never sent twice.
 */
export function chatHistory(messages: readonly ChatMessage[]): { question: string; answer: string }[] {
  return messages
    .filter((message) => message.phase === 'done' && message.outcome === 'answered' && message.text.trim().length > 0 && message.question.trim().length > 0)
    .slice(-MAX_CHAT_HISTORY_TURNS)
    .map((message) => ({ question: message.question, answer: message.text }));
}

/** What to say about today's limit: nothing, "3 left", or that today's are used up. */
export type LeftNotice = { kind: 'few'; count: number } | { kind: 'none' } | null;

export function leftNotice(left: ChatLeft | undefined): LeftNotice {
  if (!left) return null;
  if (left.questions <= 0) return { kind: 'none' };
  return left.questions <= CHAT_LEFT_NOTICE_FROM ? { kind: 'few', count: left.questions } : null;
}

/** Whether a photo can still be added today. */
export function canAddPhoto(left: ChatLeft | undefined): boolean {
  return !left || (left.questions > 0 && left.photos > 0);
}

/** What `left` becomes after an event. An error that names no count (the stream broke) keeps the last one known. */
export function leftAfter(event: ChatEvent, before: ChatLeft | undefined): ChatLeft | undefined {
  if (event.type === 'done') return event.left;
  if (event.type === 'error') return event.left ?? before;
  return before;
}

// The small words of each language: enough to tell a Spanish answer from an English one, which share their letters.
const SPANISH_WORDS = /(?<![\p{L}])(?:el|la|los|las|de|del|que|y|en|un|una|con|por|para|es|se|lo|su|al|más|pero|si|sí|como|está|puedes|sin|muy|también|cuando|hasta)(?![\p{L}])|[¿¡ñáéíóú]/giu;
const ENGLISH_WORDS = /(?<![\p{L}])(?:the|and|of|to|in|is|it|you|that|for|with|on|as|are|this|be|or|if|but|can|your|not|will|until|when|from|at)(?![\p{L}])/giu;

/**
 * The language an answer is most likely in, for reading it aloud: by its letters, and between Spanish and English by
 * their small words. When that says nothing, the app's language (English when the app is in a language with other
 * letters, since the answer is in Latin ones).
 */
export function answerLanguage(text: string, appLanguage: ChatLanguage): ChatLanguage {
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
  const hebrew = count(/[\u0590-\u05ff]/g);
  const arabic = count(/[\u0600-\u06ff\u0750-\u077f]/g);
  const cyrillic = count(/[\u0400-\u04ff]/g);
  const latin = count(/[a-zA-Z\u00c0-\u024f]/g);
  const most = Math.max(hebrew, arabic, cyrillic, latin);
  if (most === 0) return appLanguage;
  if (most === hebrew) return 'he';
  if (most === arabic) return 'ar';
  if (most === cyrillic) return 'ru';
  // A cook can ask in Spanish in an English app, and the answer follows the question.
  const spanish = count(SPANISH_WORDS);
  const english = count(ENGLISH_WORDS);
  if (spanish > english) return 'es';
  if (english > spanish) return 'en';
  return appLanguage === 'en' || appLanguage === 'es' ? appLanguage : 'en';
}

/**
 * How many characters of an answer to show after `elapsedMs`, when `shown` are on screen and `total` have arrived.
 * Steady at reading speed, faster the further behind it is, so the page never lags the server by more than a moment.
 */
export function typedLength(shown: number, total: number, elapsedMs: number): number {
  const behind = total - shown;
  if (behind <= 0) return total;
  const perSecond = Math.min(900, Math.max(70, behind * 2.5));
  return Math.min(total, shown + Math.max(1, Math.round((perSecond * elapsedMs) / 1000)));
}

/**
 * Characters Pinchat's voice reads in a second, for typing an answer in step with it. Measured on real clips: 15 in
 * English, 10 to 12 in Hebrew, which is written without most vowels, as Arabic is. An estimate is enough: the text
 * catches up with the voice at every sentence.
 */
export function spokenCharsPerSecond(language: ChatLanguage): number {
  return language === 'he' || language === 'ar' ? 11 : 15;
}

/** When today's count starts again: the next midnight UTC, which is how the server counts a day. */
export function nextChatReset(now: number): Date {
  const date = new Date(now);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1));
}
