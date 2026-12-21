import { clearConversations, sweepConversations, type ChatStorage } from "@shared/lib/recipeChat/store";

/**
 * Pinchat conversations in the browser's own storage (PIN-245): on this device only, never sent anywhere. Where
 * storage is blocked (private windows on some browsers) every call throws, and the shared store treats that as empty.
 */
export const webChatStorage: ChatStorage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key),
  keys: () => Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index)).filter((key): key is string => key != null),
};

/** When the app opens: conversations older than 24 hours go, also when Pinchat is never opened again. */
export function tidyChats(): void {
  if (typeof window === "undefined") return;
  void sweepConversations(webChatStorage, Date.now());
}

/** Signing out removes every conversation kept in this browser. */
export function forgetChats(): void {
  if (typeof window === "undefined") return;
  void clearConversations(webChatStorage);
}
