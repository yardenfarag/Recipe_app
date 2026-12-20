"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";

import type { ChatFetch } from "@shared/lib/recipeChat/api";
import { createChatController, type ChatController, type ChatState } from "@shared/lib/recipeChat/controller";
import { recipeRefKey, type RecipeRef } from "@shared/lib/recipeChat/types";

import { useAuth } from "@/components/AuthProvider";
import { webChatStorage } from "@/lib/chat/chatStorage";
import { getSupabase } from "@/lib/supabase";

const browserFetch: ChatFetch = (url, init) => fetch(url, init);

const EMPTY: ChatState = { ready: false, noticeSeen: false, messages: [], left: undefined, suggestions: null, blocked: null, resetsAt: null };
const noSubscribe = () => () => undefined;
const empty = () => EMPTY;

/**
 * The Pinchat conversation on one recipe, for the signed-in cook (PIN-245). Null for a guest. It outlives the panel:
 * closing and opening again shows the same conversation, and an answer keeps arriving while the panel is closed.
 *
 * The conversation is made once per account and recipe. Nothing that a build may rewrite into a new value on every
 * render (a default parameter, an inline function) is among what it depends on: that once made a new conversation
 * on every render, in the production build only, and froze the page.
 */
export function useRecipeChat(recipe: RecipeRef): { chat: ChatController; state: ChatState } | null {
  const { user } = useAuth();
  const userId = user?.id;
  const key = recipeRefKey(recipe);
  const chat = useMemo(() => {
    if (!userId) return null;
    getSupabase();
    return createChatController({ fetch: browserFetch, storage: webChatStorage, userId, recipe });
    // One conversation per account and recipe: `key` stands for `recipe`, a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, key]);

  // Leaving the page stops an answer on its way.
  useEffect(() => () => chat?.dispose(), [chat]);

  const state = useSyncExternalStore(chat?.subscribe ?? noSubscribe, chat?.getState ?? empty, empty);
  return useMemo(() => (chat ? { chat, state } : null), [chat, state]);
}
