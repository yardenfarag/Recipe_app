import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { chatControllerFor, chatControllerId, holdChatController } from '@/lib/chat/chatControllers';
import type { ChatController, ChatState } from '@shared/lib/recipeChat/controller';
import { recipeRefKey, type RecipeRef } from '@shared/lib/recipeChat/types';

export type RecipeChatSession = { chat: ChatController; state: ChatState };

const EMPTY: ChatState = {
  ready: false,
  noticeSeen: false,
  messages: [],
  left: undefined,
  suggestions: null,
  blocked: null,
  resetsAt: null,
};

function noSubscribe(): () => void {
  return unsubscribed;
}
function unsubscribed(): void {}
function emptyState(): ChatState {
  return EMPTY;
}

/**
 * This account's Pinchat conversation on one recipe (PIN-245). Null for a guest. Every caller on the same recipe
 * gets the same controller, so the sheet on the recipe's page and the panel over cook mode are one conversation,
 * and an answer goes on being written while the panel is closed. It is let go when the last caller unmounts.
 *
 * The controller's identity depends on the account and the recipe only: `recipe` is usually a new object on every
 * render, and a controller made per render would open, update and render without end.
 */
export function useRecipeChat(recipe: RecipeRef): RecipeChatSession | null {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const key = recipeRefKey(recipe);

  const chat = useMemo(
    () => (userId ? chatControllerFor(userId, recipe) : null),
    // `recipe` is named by `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, key],
  );

  useEffect(() => {
    if (!chat || !userId) return;
    return holdChatController(chatControllerId(userId, recipe), chat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat, userId, key]);

  const state = useSyncExternalStore(chat ? chat.subscribe : noSubscribe, chat ? chat.getState : emptyState);
  return useMemo(() => (chat ? { chat, state } : null), [chat, state]);
}
