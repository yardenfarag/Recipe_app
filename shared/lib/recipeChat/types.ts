/**
 * What the `recipe-chat` function takes and sends (PIN-245, ADR 046). The server's own types are in
 * supabase/functions/_shared/recipeChat; these are the app's side of the same wire.
 */

export const CHAT_LANGUAGES = ['en', 'he', 'es', 'ru', 'ar'] as const;
export type ChatLanguage = (typeof CHAT_LANGUAGES)[number];

export function isChatLanguage(value: unknown): value is ChatLanguage {
  return typeof value === 'string' && (CHAT_LANGUAGES as readonly string[]).includes(value);
}

/** The app language as the server takes it ("he-IL" → "he"); English for one it doesn't have. */
export function chatLanguageOf(language: string | null | undefined): ChatLanguage {
  const base = (language ?? '').toLowerCase().split(/[-_]/)[0];
  return isChatLanguage(base) ? base : 'en';
}

/** Where the recipe is. The server loads it itself and checks that this cook may open it. */
export type RecipeRef = { kind: 'library'; id: string } | { kind: 'hub'; id: string } | { kind: 'share'; token: string };

/** One name per recipe, for the conversation kept on the device. */
export function recipeRefKey(ref: RecipeRef): string {
  return ref.kind === 'share' ? `share:${ref.token}` : `${ref.kind}:${ref.id.toLowerCase()}`;
}

/** Questions left today. Null: no limit (an admin). */
export type ChatLeft = { questions: number; photos: number } | null;

export const CHAT_DAILY_QUESTIONS = 20;
export const CHAT_DAILY_PHOTOS = 10;
/** The cook is told when this many are left. */
export const CHAT_LEFT_NOTICE_FROM = 3;
export const MAX_CHAT_QUESTION_CHARS = 500;
/** The counter shows from here. */
export const CHAT_COUNTER_FROM = 400;
export const MAX_CHAT_HISTORY_TURNS = 10;
export const MAX_CHAT_REPORT_NOTE_CHARS = 300;

export const FIXED_TOPICS = ['emergency_allergy', 'emergency_choking', 'emergency_burn', 'emergency_fire', 'canning', 'wild_mushrooms'] as const;
export type FixedTopic = (typeof FIXED_TOPICS)[number];

export const FIXED_TEXT_KEYS = [...FIXED_TOPICS, 'off_topic', 'photo_not_cooking', 'photo_unclear'] as const;
/** A text we wrote, shown instead of an AI answer. */
export type FixedText = (typeof FIXED_TEXT_KEYS)[number];

export function isEmergency(topic: FixedText): boolean {
  return topic.startsWith('emergency_');
}

export const DONENESS_FOODS = ['meat', 'fish', 'eggs', 'leftovers'] as const;
export type DonenessFood = (typeof DONENESS_FOODS)[number];

export const BABY_FOODS = ['honey', 'popcorn'] as const;
export type BabyFood = (typeof BABY_FOODS)[number];

export type AnswerOutcome = 'answered' | 'fixed' | 'declined' | 'photo_rejected' | 'photo_unclear';

export type ChatWarningEvent =
  /** The answer names a food on the cook's avoid list. Allergen keys (`avoid.allergens.*`), and their own typed items. */
  | { type: 'warning'; kind: 'avoid'; allergens: string[]; items: string[]; dislikes: string[] }
  /** `pet`: "dog" or "cat"; `foods`: keys of `pets.foods.*`. */
  | { type: 'warning'; kind: 'pet'; pet: 'dog' | 'cat'; foods: string[] }
  | { type: 'warning'; kind: 'baby'; foods: BabyFood[] };

export type ChatEvent =
  /**
   * One checked sentence, with the white space after it. `say` is its pass: with it the sentence can be read aloud in
   * Pinchat's voice at once, before the rest of the answer is here. An older server sends none.
   */
  | { type: 'text'; text: string; say?: string | null }
  | ChatWarningEvent
  /** "A photo can't tell you it's safe", with the temperatures for these foods. */
  | { type: 'note'; kind: 'doneness'; foods: DonenessFood[] }
  | { type: 'fixed'; topic: FixedText; language: ChatLanguage }
  | { type: 'done'; outcome: AnswerOutcome; counted: boolean; left: ChatLeft; ticket: string | null; cut: boolean }
  /** Nothing usable came. Never counted. */
  | { type: 'error'; code: 'failed' | 'photo_check_failed'; left: ChatLeft };

const strings = (value: unknown, max = 12): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 80).slice(0, max) : [];

const oneOf = <T extends string>(all: readonly T[], value: unknown): value is T => typeof value === 'string' && (all as readonly string[]).includes(value);

export function readChatLeft(value: unknown): ChatLeft {
  if (!value || typeof value !== 'object') return null;
  const { questions, photos } = value as Record<string, unknown>;
  if (typeof questions !== 'number' || typeof photos !== 'number') return null;
  return { questions: Math.max(0, Math.floor(questions)), photos: Math.max(0, Math.floor(photos)) };
}

const OUTCOMES: readonly AnswerOutcome[] = ['answered', 'fixed', 'declined', 'photo_rejected', 'photo_unclear'];

/**
 * One event off the wire, or null for anything that isn't one. The app shows only what passes here, so a new kind of
 * event from a newer server is skipped and not half-shown.
 */
export function readChatEvent(raw: unknown): ChatEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const event = raw as Record<string, unknown>;
  switch (event.type) {
    case 'text':
      if (typeof event.text !== 'string' || event.text.length === 0 || event.text.length > 2000) return null;
      return typeof event.say === 'string' && event.say.length > 0 && event.say.length <= 700 ? { type: 'text', text: event.text, say: event.say } : { type: 'text', text: event.text };
    case 'warning': {
      if (event.kind === 'avoid') {
        const warning = { type: 'warning', kind: 'avoid', allergens: strings(event.allergens), items: strings(event.items), dislikes: strings(event.dislikes) } as const;
        return warning.allergens.length + warning.items.length + warning.dislikes.length > 0 ? warning : null;
      }
      if (event.kind === 'pet' && (event.pet === 'dog' || event.pet === 'cat')) {
        const foods = strings(event.foods);
        return foods.length > 0 ? { type: 'warning', kind: 'pet', pet: event.pet, foods } : null;
      }
      if (event.kind === 'baby') {
        const foods = strings(event.foods).filter((food): food is BabyFood => oneOf(BABY_FOODS, food));
        return foods.length > 0 ? { type: 'warning', kind: 'baby', foods } : null;
      }
      return null;
    }
    case 'note': {
      if (event.kind !== 'doneness') return null;
      const foods = strings(event.foods).filter((food): food is DonenessFood => oneOf(DONENESS_FOODS, food));
      return { type: 'note', kind: 'doneness', foods };
    }
    case 'fixed':
      return oneOf(FIXED_TEXT_KEYS, event.topic) ? { type: 'fixed', topic: event.topic, language: isChatLanguage(event.language) ? event.language : 'en' } : null;
    case 'done':
      // An outcome this version doesn't know (a newer server) still ends the answer: what was shown stays as it is.
      return {
        type: 'done',
        outcome: oneOf(OUTCOMES, event.outcome) ? event.outcome : 'answered',
        counted: event.counted === true,
        left: readChatLeft(event.left),
        ticket: typeof event.ticket === 'string' && event.ticket.length <= 700 ? event.ticket : null,
        cut: event.cut === true,
      };
    case 'error':
      return { type: 'error', code: event.code === 'photo_check_failed' ? 'photo_check_failed' : 'failed', left: readChatLeft(event.left) };
    default:
      return null;
  }
}
