/**
 * Pinchat on the phone (PIN-245, ADR 046): where conversations are kept, how the server is called, and the one
 * controller per account and recipe that every panel on that recipe shares (the sheet on the recipe's page and the
 * panel over cook mode show the same conversation).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { ChatFetch } from '@shared/lib/recipeChat/api';
import { createChatController, type ChatController } from '@shared/lib/recipeChat/controller';
import { clearConversations, sweepConversations, type ChatStorage } from '@shared/lib/recipeChat/store';
import { recipeRefKey, type RecipeRef } from '@shared/lib/recipeChat/types';

/** Conversations in the phone's own storage: on this device only, never sent anywhere. */
export const phoneChatStorage: ChatStorage = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
  keys: () => AsyncStorage.getAllKeys(),
};

let streamingFetch: Promise<ChatFetch | null> | null = null;

/**
 * Expo's fetch, which hands the answer over as it is written. React Native's own gives it only once it is whole.
 * Loaded when first needed, so a build without the module still answers (all at once) instead of failing.
 */
function expoFetch(): Promise<ChatFetch | null> {
  streamingFetch ??= import('expo/fetch')
    .then(({ fetch: streaming }): ChatFetch => (url, init) => streaming(url, init))
    .catch(() => null);
  return streamingFetch;
}

function plainFetch(url: string, init: Parameters<ChatFetch>[1]): ReturnType<ChatFetch> {
  return fetch(url, init);
}

export async function phoneChatFetch(url: string, init: Parameters<ChatFetch>[1]): ReturnType<ChatFetch> {
  return ((await expoFetch()) ?? plainFetch)(url, init);
}

type Held = { chat: ChatController; holders: number; at: number };

const live = new Map<string, Held>();
/** A controller made in a render that was thrown away is never held; it is dropped once it is this old. */
const UNHELD_MS = 60_000;

export function chatControllerId(userId: string, recipe: RecipeRef): string {
  return `${userId}|${recipeRefKey(recipe)}`;
}

/** The controller of this account's conversation on this recipe: the same one for as long as anything holds it. */
export function chatControllerFor(userId: string, recipe: RecipeRef): ChatController {
  const id = chatControllerId(userId, recipe);
  const held = live.get(id);
  if (held) return held.chat;
  const now = Date.now();
  for (const [other, entry] of live) {
    if (entry.holders === 0 && now - entry.at > UNHELD_MS) live.delete(other);
  }
  const chat = createChatController({ fetch: phoneChatFetch, storage: phoneChatStorage, userId, recipe });
  live.set(id, { chat, holders: 0, at: now });
  return chat;
}

/**
 * A screen is using this controller. Call what it returns when the screen goes: with nobody left, a running answer
 * is stopped and the controller (with the photos it held in memory) is let go. The kept conversation stays.
 */
export function holdChatController(id: string, chat: ChatController): () => void {
  let held = live.get(id);
  if (!held || held.chat !== chat) {
    held = { chat, holders: 0, at: Date.now() };
    live.set(id, held);
  }
  held.holders += 1;
  const mine = held;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    mine.holders -= 1;
    if (mine.holders > 0) return;
    mine.chat.dispose();
    if (live.get(id) === mine) live.delete(id);
  };
}

/**
 * Sweeping and clearing run one after the other, never together: a sweep that was half-way through a conversation
 * when sign-out cleared it would otherwise write that conversation back.
 */
let housekeeping: Promise<void> = Promise.resolve();

function afterHousekeeping(work: () => Promise<void>): void {
  housekeeping = housekeeping.then(work).catch(() => undefined);
}

/** Signing out: every conversation kept on this phone goes, and so does what is on screen or still being answered. */
export function forgetChats(): void {
  for (const held of live.values()) void held.chat.startOver().catch(() => undefined);
  live.clear();
  afterHousekeeping(() => clearConversations(phoneChatStorage));
}

/**
 * The app opened with someone signed in: conversations older than 24 hours go now, also on recipes whose panel is
 * never opened again. (The panel does the same for its own recipe each time it opens.)
 */
export function sweepOldChats(): void {
  afterHousekeeping(() => sweepConversations(phoneChatStorage, Date.now()));
}

// ── Coming back from sign-up ───────────────────────────────────────────────────────────────────

let intent: { key: string; at: number } | null = null;
const INTENT_MS = 15 * 60_000;

/** A guest pressed "Ask Pinchat" and was sent to sign up: the panel opens when they are back on this recipe. */
export function rememberChatIntent(recipe: RecipeRef): void {
  intent = { key: recipeRefKey(recipe), at: Date.now() };
}

/** True once, on the recipe the guest asked from. */
export function takeChatIntent(recipe: RecipeRef): boolean {
  if (!intent || intent.key !== recipeRefKey(recipe)) return false;
  const fresh = Date.now() - intent.at < INTENT_MS;
  intent = null;
  return fresh;
}

/** For tests. */
export function resetChatControllers(): void {
  live.clear();
  intent = null;
  streamingFetch = null;
  housekeeping = Promise.resolve();
}
