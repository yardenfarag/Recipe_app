/**
 * Where a Pinchat conversation is kept: on the device only, one per recipe and account, each message for 24 hours
 * (PIN-245, ADR 046). The server keeps none of it. Signing out removes every conversation on the device.
 *
 * Each app passes its own storage: `localStorage` on the web, AsyncStorage on the phone. A storage that fails (private
 * mode, a full disk) is the same as an empty one: the conversation then lasts as long as the panel is open.
 */
import { type ChatMessage, NO_WARNINGS, type ChatWarnings } from './conversation';
import { BABY_FOODS, DONENESS_FOODS, FIXED_TEXT_KEYS, type FixedText, isChatLanguage, recipeRefKey, type RecipeRef } from './types';

export interface ChatStorage {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
  /** Every key in the storage. */
  keys(): Promise<readonly string[]> | readonly string[];
}

export const CHAT_KEEP_MS = 24 * 60 * 60 * 1000;
/** Old enough to be the cook's, new enough to be worth the bytes. */
const MAX_KEPT_MESSAGES = 40;
const MAX_KEPT_BYTES = 400_000;

const CONVERSATION_PREFIX = 'pinch:chat:v1:';
const CONSENT_PREFIX = 'pinch:chat-notice:v1:';

export function conversationKey(userId: string, recipe: RecipeRef): string {
  return `${CONVERSATION_PREFIX}${userId}:${recipeRefKey(recipe)}`;
}

type Stored = { v: 1; messages: ChatMessage[] };

const stringList = (value: unknown, max: number): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length <= 80).slice(0, max) : [];

function reviveWarnings(raw: unknown): ChatWarnings {
  if (!raw || typeof raw !== 'object') return NO_WARNINGS;
  const value = raw as Record<string, unknown>;
  const pets = Array.isArray(value.pets)
    ? value.pets.flatMap((line): ChatWarnings['pets'] => {
        const item = line as { pet?: unknown; foods?: unknown } | null;
        return item && (item.pet === 'dog' || item.pet === 'cat') ? [{ pet: item.pet, foods: stringList(item.foods, 12) }] : [];
      })
    : [];
  return {
    allergens: stringList(value.allergens, 12),
    allergyItems: stringList(value.allergyItems, 12),
    dislikes: stringList(value.dislikes, 12),
    pets,
    baby: stringList(value.baby, 4).filter((food): food is ChatWarnings['baby'][number] => (BABY_FOODS as readonly string[]).includes(food)),
  };
}

/** A kept message, checked piece by piece: what is in storage is text anyone with the device could have changed. */
function reviveMessage(raw: unknown, now: number): ChatMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== 'string' || typeof value.at !== 'number' || typeof value.question !== 'string' || typeof value.text !== 'string') return null;
  if (value.at > now + 60_000 || now - value.at >= CHAT_KEEP_MS) return null;
  const fixedRaw = value.fixed as { topic?: unknown; language?: unknown } | null | undefined;
  const fixed =
    fixedRaw && (FIXED_TEXT_KEYS as readonly unknown[]).includes(fixedRaw.topic) && isChatLanguage(fixedRaw.language)
      ? { topic: fixedRaw.topic as FixedText, language: fixedRaw.language }
      : null;
  if (!value.text.trim() && !fixed) return null;
  const photo = value.photo as { thumbnail?: unknown } | null | undefined;
  const thumbnail = photo && typeof photo.thumbnail === 'string' && photo.thumbnail.startsWith('data:image/jpeg;base64,') ? photo.thumbnail : null;
  const outcomes = ['answered', 'fixed', 'declined', 'photo_rejected', 'photo_unclear'] as const;
  return {
    id: value.id,
    at: value.at,
    question: value.question.slice(0, 600),
    photo: photo ? { thumbnail } : null,
    step: typeof value.step === 'number' && Number.isInteger(value.step) ? value.step : null,
    phase: 'done',
    text: value.text.slice(0, 8000),
    warnings: reviveWarnings(value.warnings),
    doneness: Array.isArray(value.doneness)
      ? stringList(value.doneness, 4).filter((food): food is (typeof DONENESS_FOODS)[number] => (DONENESS_FOODS as readonly string[]).includes(food))
      : null,
    fixed,
    outcome: outcomes.find((outcome) => outcome === value.outcome) ?? null,
    cut: value.cut === true,
    problem: null,
    ticket: typeof value.ticket === 'string' && value.ticket.length <= 700 ? value.ticket : null,
    vote: value.vote === 'up' || value.vote === 'down' ? value.vote : null,
    reported: value.reported === true,
  };
}

/** The messages worth keeping: finished ones with something to show, not older than 24 hours. */
export function keptMessages(messages: readonly ChatMessage[], now: number): ChatMessage[] {
  return messages
    .filter((message) => message.phase === 'done' && now - message.at < CHAT_KEEP_MS && (message.text.trim().length > 0 || message.fixed !== null))
    .slice(-MAX_KEPT_MESSAGES);
}

function parseStored(text: string | null, now: number): ChatMessage[] {
  if (!text) return [];
  try {
    const stored = JSON.parse(text) as Partial<Stored> | null;
    if (!stored || stored.v !== 1 || !Array.isArray(stored.messages)) return [];
    return stored.messages.flatMap((raw) => reviveMessage(raw, now) ?? []).slice(-MAX_KEPT_MESSAGES);
  } catch {
    return [];
  }
}

/** The conversation on this recipe, without what is older than 24 hours. Empty when there is none. */
export async function loadConversation(storage: ChatStorage, userId: string, recipe: RecipeRef, now: number): Promise<ChatMessage[]> {
  try {
    return parseStored(await storage.getItem(conversationKey(userId, recipe)), now);
  } catch {
    return [];
  }
}

/** Keeps the conversation, or removes it when nothing is left to keep ("Start over"). */
export async function saveConversation(storage: ChatStorage, userId: string, recipe: RecipeRef, messages: readonly ChatMessage[], now: number): Promise<void> {
  const key = conversationKey(userId, recipe);
  let kept = keptMessages(messages, now);
  try {
    if (kept.length === 0) {
      await storage.removeItem(key);
      return;
    }
    let text = JSON.stringify({ v: 1, messages: kept } satisfies Stored);
    // Too big (many photos): the small pictures go first, then the oldest messages.
    if (text.length > MAX_KEPT_BYTES) {
      kept = kept.map((message) => (message.photo ? { ...message, photo: { thumbnail: null } } : message));
      text = JSON.stringify({ v: 1, messages: kept } satisfies Stored);
    }
    while (text.length > MAX_KEPT_BYTES && kept.length > 1) {
      kept = kept.slice(1);
      text = JSON.stringify({ v: 1, messages: kept } satisfies Stored);
    }
    await storage.setItem(key, text);
  } catch {
    // Not kept: the conversation lives as long as the panel does.
  }
}

/** Removes conversations whose every message is older than 24 hours, whoever's they are. Run when the app opens and when the panel opens. */
export async function sweepConversations(storage: ChatStorage, now: number): Promise<void> {
  try {
    for (const key of await storage.keys()) {
      if (!key.startsWith(CONVERSATION_PREFIX)) continue;
      const text = await storage.getItem(key);
      const kept = parseStored(text, now);
      if (kept.length === 0) await storage.removeItem(key);
      else if (text && JSON.stringify({ v: 1, messages: kept }).length < text.length) await storage.setItem(key, JSON.stringify({ v: 1, messages: kept } satisfies Stored));
    }
  } catch {
    // Nothing to do: each conversation is checked again when it is opened.
  }
}

/** Signing out: every conversation on this device goes, for every account that used it. */
export async function clearConversations(storage: ChatStorage): Promise<void> {
  try {
    for (const key of await storage.keys()) {
      if (key.startsWith(CONVERSATION_PREFIX)) await storage.removeItem(key);
    }
  } catch {
    // Storage is blocked, so nothing was kept either.
  }
}

/** Whether this cook has read the "before you ask" notice on this device. */
export async function hasSeenChatNotice(storage: ChatStorage, userId: string): Promise<boolean> {
  try {
    return (await storage.getItem(`${CONSENT_PREFIX}${userId}`)) === '1';
  } catch {
    return false;
  }
}

export async function markChatNoticeSeen(storage: ChatStorage, userId: string): Promise<void> {
  try {
    await storage.setItem(`${CONSENT_PREFIX}${userId}`, '1');
  } catch {
    // Asked again next time.
  }
}
