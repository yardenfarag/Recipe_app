/**
 * The hook around a Pinchat conversation (PIN-245): one controller per account and recipe, whatever renders.
 * React Native Testing Library v14: renderHook is async, always await it.
 */
import { act, renderHook } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { chatControllerFor, resetChatControllers } from '@/lib/chat/chatControllers';
import { conversationKey } from '@shared/lib/recipeChat/store';
import type { RecipeRef } from '@shared/lib/recipeChat/types';

import { forgetChatEnabled, useChatEnabled } from './useChatEnabled';
import { useRecipeChat } from './useRecipeChat';

const h = vi.hoisted(() => ({
  user: { id: 'user-1' } as { id: string } | null,
  loading: false,
  storage: new Map<string, string>(),
  enabled: vi.fn(async () => true),
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: h.user, loading: h.loading }) }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => h.storage.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => void h.storage.set(key, value)),
    removeItem: vi.fn(async (key: string) => void h.storage.delete(key)),
    getAllKeys: vi.fn(async () => [...h.storage.keys()]),
  },
}));
vi.mock('expo/fetch', () => ({ fetch: vi.fn() }));
vi.mock('@shared/lib/supabase/client', () => ({ supabase: {}, supabaseEndpoint: () => null }));
vi.mock('@shared/lib/recipeChat/api', async (original) => ({
  ...(await original<typeof import('@shared/lib/recipeChat/api')>()),
  fetchChatEnabled: h.enabled,
}));

beforeEach(() => {
  h.user = { id: 'user-1' };
  h.loading = false;
  h.storage.clear();
  h.enabled.mockReset();
  h.enabled.mockResolvedValue(true);
  resetChatControllers();
  forgetChatEnabled();
});

describe('useRecipeChat', () => {
  it('keeps one controller while the screen renders again with a new object for the same recipe', async () => {
    const { result, rerender } = await renderHook(({ recipe }: { recipe: RecipeRef }) => useRecipeChat(recipe), {
      initialProps: { recipe: { kind: 'library', id: 'r1' } },
    });
    const first = result.current?.chat;
    expect(first).toBeDefined();
    for (let turn = 0; turn < 5; turn += 1) await rerender({ recipe: { kind: 'library', id: 'r1' } });
    expect(result.current?.chat).toBe(first);

    await rerender({ recipe: { kind: 'library', id: 'r2' } });
    expect(result.current?.chat).not.toBe(first);
  });

  it('gives the sheet on the page and the panel over cook mode the same conversation', async () => {
    const page = await renderHook(() => useRecipeChat({ kind: 'hub', id: 'c1' }));
    const cookMode = await renderHook(() => useRecipeChat({ kind: 'hub', id: 'c1' }));
    expect(cookMode.result.current?.chat).toBe(page.result.current?.chat);

    // Cook mode closes: the page still holds it.
    await cookMode.unmount();
    expect(chatControllerFor('user-1', { kind: 'hub', id: 'c1' })).toBe(page.result.current?.chat);
  });

  it('follows the controller: the kept conversation is read when the panel opens', async () => {
    const recipe = { kind: 'library', id: 'r1' } as const;
    const { result } = await renderHook(() => useRecipeChat(recipe));
    expect(result.current?.state.ready).toBe(false);
    await act(async () => {
      await result.current?.chat.open({ recipe, language: 'en', view: null });
    });
    expect(result.current?.state).toMatchObject({ ready: true, noticeSeen: false, messages: [] });
    expect(h.storage.has(conversationKey('user-1', recipe))).toBe(false);
  });

  it('stops the answer and lets the controller go when the last screen using it unmounts', async () => {
    const recipe = { kind: 'library', id: 'r1' } as const;
    const { result, unmount } = await renderHook(() => useRecipeChat(recipe));
    const chat = result.current!.chat;
    const dispose = vi.spyOn(chat, 'dispose');
    await unmount();
    expect(dispose).toHaveBeenCalledOnce();
    expect(chatControllerFor('user-1', recipe)).not.toBe(chat);
  });

  it('is nothing for a guest, and a new conversation for the next account', async () => {
    h.user = null;
    const { result, rerender } = await renderHook(() => useRecipeChat({ kind: 'hub', id: 'c1' }));
    expect(result.current).toBeNull();

    h.user = { id: 'user-1' };
    await rerender(undefined);
    const first = result.current?.chat;
    expect(first).toBeDefined();

    h.user = { id: 'user-2' };
    await rerender(undefined);
    expect(result.current?.chat).not.toBe(first);
  });
});

describe('useChatEnabled', () => {
  it('is false until the server has said yes, and asks once per account', async () => {
    let answer: (enabled: boolean) => void = () => undefined;
    h.enabled.mockReturnValueOnce(new Promise<boolean>((resolve) => (answer = resolve)));
    const first = await renderHook(() => useChatEnabled());
    // The button never flashes for someone who doesn't have it.
    expect(first.result.current).toBe(false);
    await act(async () => answer(true));
    expect(first.result.current).toBe(true);

    const second = await renderHook(() => useChatEnabled());
    await vi.waitFor(() => expect(second.result.current).toBe(true));
    expect(h.enabled).toHaveBeenCalledOnce();
  });

  it('asks again after a no, which can be a read that failed', async () => {
    h.enabled.mockResolvedValueOnce(false);
    const first = await renderHook(() => useChatEnabled());
    await act(async () => {});
    expect(first.result.current).toBe(false);

    const second = await renderHook(() => useChatEnabled());
    await vi.waitFor(() => expect(second.result.current).toBe(true));
    expect(h.enabled).toHaveBeenCalledTimes(2);
  });

  it('does not ask where there is no recipe to ask about, or before it is known who is signed in', async () => {
    const preview = await renderHook(() => useChatEnabled(false));
    h.loading = true;
    const starting = await renderHook(() => useChatEnabled());
    await act(async () => {});
    expect(preview.result.current).toBe(false);
    expect(starting.result.current).toBe(false);
    expect(h.enabled).not.toHaveBeenCalled();
  });

  it('asks for a guest and for the account apart', async () => {
    h.user = null;
    h.enabled.mockResolvedValueOnce(false);
    const { result, rerender } = await renderHook(() => useChatEnabled());
    await act(async () => {});
    expect(result.current).toBe(false);

    h.user = { id: 'user-1' };
    await rerender(undefined);
    await vi.waitFor(() => expect(result.current).toBe(true));
  });
});
