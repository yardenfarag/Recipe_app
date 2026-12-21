/**
 * Pinchat on the phone (PIN-245): the storage the shared store is given, the fetch that streams, and the one
 * controller per account and recipe.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clearConversations, conversationKey, sweepConversations } from '@shared/lib/recipeChat/store';

import {
  chatControllerFor,
  chatControllerId,
  forgetChats,
  holdChatController,
  phoneChatFetch,
  phoneChatStorage,
  rememberChatIntent,
  resetChatControllers,
  sweepOldChats,
  takeChatIntent,
} from './chatControllers';

const h = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  expoFetch: vi.fn(async (_url: string, _init: unknown) => ({ ok: true, status: 200, text: async () => 'expo', body: null })),
  expoMissing: false,
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => h.storage.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => void h.storage.set(key, value)),
    removeItem: vi.fn(async (key: string) => void h.storage.delete(key)),
    getAllKeys: vi.fn(async () => [...h.storage.keys()]),
  },
}));
vi.mock('expo/fetch', () => ({
  get fetch() {
    if (h.expoMissing) throw new Error('no native module');
    return h.expoFetch;
  },
}));
vi.mock('@shared/lib/supabase/client', () => ({ supabase: {}, supabaseEndpoint: () => null }));

const library = { kind: 'library', id: 'r1' } as const;
const init = { method: 'POST' as const, headers: {}, body: '{}' };

beforeEach(() => {
  h.storage.clear();
  h.expoFetch.mockClear();
  h.expoMissing = false;
  resetChatControllers();
});

describe('the phone’s chat storage', () => {
  it('lists every key, so the shared store can sweep and clear conversations', async () => {
    const mine = conversationKey('user-1', library);
    h.storage.set(mine, JSON.stringify({ v: 1, messages: [] }));
    h.storage.set('pinch:appLanguage', 'he');
    expect(await phoneChatStorage.keys()).toEqual([mine, 'pinch:appLanguage']);

    // Nothing in it is newer than 24 hours: the sweep removes it and leaves the rest of the phone's storage alone.
    await sweepConversations(phoneChatStorage, Date.now());
    expect([...h.storage.keys()]).toEqual(['pinch:appLanguage']);
  });

  it('removes every account’s conversations when asked to clear', async () => {
    h.storage.set(conversationKey('user-1', library), 'x');
    h.storage.set(conversationKey('user-2', { kind: 'hub', id: 'c1' }), 'y');
    h.storage.set('pinch:cookReadAloud', 'on');
    await clearConversations(phoneChatStorage);
    expect([...h.storage.keys()]).toEqual(['pinch:cookReadAloud']);
  });
});

describe('the fetch Pinchat uses', () => {
  it('is Expo’s, which hands over the answer as it is written', async () => {
    const response = await phoneChatFetch('https://x.test/functions/v1/recipe-chat', init);
    expect(h.expoFetch).toHaveBeenCalledWith('https://x.test/functions/v1/recipe-chat', init);
    expect(await response.text()).toBe('expo');
  });

  it('falls back to the plain one on a build without Expo’s', async () => {
    h.expoMissing = true;
    const plain = vi.fn(async () => ({ ok: true, status: 200, text: async () => 'plain' }));
    vi.stubGlobal('fetch', plain);
    try {
      const response = await phoneChatFetch('https://x.test/f', init);
      expect(await response.text()).toBe('plain');
      expect(h.expoFetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('one controller per account and recipe', () => {
  it('is the same for the same account and recipe, whatever object names the recipe', () => {
    const first = chatControllerFor('user-1', { kind: 'library', id: 'r1' });
    expect(chatControllerFor('user-1', { kind: 'library', id: 'r1' })).toBe(first);
    expect(chatControllerFor('user-2', library)).not.toBe(first);
    expect(chatControllerFor('user-1', { kind: 'hub', id: 'r1' })).not.toBe(first);
  });

  it('lives while anything holds it, and stops its answer when the last holder lets go', () => {
    const chat = chatControllerFor('user-1', library);
    const dispose = vi.spyOn(chat, 'dispose');
    const id = chatControllerId('user-1', library);
    const releaseSheet = holdChatController(id, chat);
    const releasePanel = holdChatController(id, chat);

    releaseSheet();
    releaseSheet();
    expect(dispose).not.toHaveBeenCalled();
    expect(chatControllerFor('user-1', library)).toBe(chat);

    releasePanel();
    expect(dispose).toHaveBeenCalledOnce();
    expect(chatControllerFor('user-1', library)).not.toBe(chat);
  });

  it('is held again by a screen that mounts, unmounts and mounts (React’s double effects)', () => {
    const chat = chatControllerFor('user-1', library);
    const id = chatControllerId('user-1', library);
    holdChatController(id, chat)();
    holdChatController(id, chat);
    expect(chatControllerFor('user-1', library)).toBe(chat);
  });
});

describe('signing out', () => {
  it('removes the conversations kept on the phone and empties the one on screen', async () => {
    h.storage.set(conversationKey('user-1', library), 'kept');
    h.storage.set(conversationKey('user-9', { kind: 'share', token: 'abc' }), 'someone else');
    const chat = chatControllerFor('user-1', library);
    const startOver = vi.spyOn(chat, 'startOver');
    holdChatController(chatControllerId('user-1', library), chat);

    forgetChats();
    await vi.waitFor(() => expect([...h.storage.keys()]).toEqual([]));
    expect(startOver).toHaveBeenCalledOnce();
    // The next account on this phone starts with a controller of its own.
    expect(chatControllerFor('user-1', library)).not.toBe(chat);
  });
});

describe('when the app opens', () => {
  const kept = (at: number) =>
    JSON.stringify({ v: 1, messages: [{ id: `m${at}`, at, question: 'Can I freeze it?', text: 'Yes.', phase: 'done' }] });

  it('removes conversations older than 24 hours, on every recipe, without the panel being opened', async () => {
    const now = Date.now();
    const old = conversationKey('user-1', library);
    const recent = conversationKey('user-1', { kind: 'hub', id: 'c1' });
    h.storage.set(old, kept(now - 25 * 60 * 60 * 1000));
    h.storage.set(recent, kept(now - 60 * 60 * 1000));
    h.storage.set('pinch:chat-notice:v1:user-1', '1');

    sweepOldChats();
    await vi.waitFor(() => expect(h.storage.has(old)).toBe(false));
    expect(h.storage.has(recent)).toBe(true);
    // Having read "Before you ask" is not a conversation.
    expect(h.storage.get('pinch:chat-notice:v1:user-1')).toBe('1');
  });

  it('never writes a conversation back after sign-out cleared it', async () => {
    const now = Date.now();
    const key = conversationKey('user-1', library);
    // One message to drop and one to keep: the sweep rewrites this conversation.
    h.storage.set(
      key,
      JSON.stringify({
        v: 1,
        messages: [
          { id: 'old', at: now - 25 * 60 * 60 * 1000, question: 'Old?', text: 'Old.', phase: 'done' },
          { id: 'new', at: now - 1000, question: 'New?', text: 'New.', phase: 'done' },
        ],
      }),
    );
    sweepOldChats();
    forgetChats();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect([...h.storage.keys()]).toEqual([]);
  });
});

describe('coming back from sign-up', () => {
  it('is remembered for the recipe the guest asked from, once', () => {
    rememberChatIntent({ kind: 'hub', id: 'c1' });
    expect(takeChatIntent({ kind: 'hub', id: 'c2' })).toBe(false);
    expect(takeChatIntent({ kind: 'hub', id: 'c1' })).toBe(true);
    expect(takeChatIntent({ kind: 'hub', id: 'c1' })).toBe(false);
  });

  it('is forgotten after a quarter of an hour', () => {
    vi.useFakeTimers();
    try {
      rememberChatIntent(library);
      vi.advanceTimersByTime(16 * 60_000);
      expect(takeChatIntent(library)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
