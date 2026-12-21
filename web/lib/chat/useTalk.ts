"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { createTalk, type Talk, type TalkHands, type TalkState } from "@shared/lib/recipeChat/talk";

import { hearingSupported, listen } from "@/lib/chat/hearing";

const noSubscribe = () => () => undefined;
const OFF: TalkState = { phase: "off", heard: "", ended: null };

/**
 * Pinchat's conversation mode in the browser. `supported` is false where the browser can't listen (Firefox), and on
 * the server. The conversation stops when `active` turns off (the panel closed), when the tab is hidden and on
 * unmount: a microphone is never left open behind the cook's back.
 */
export function useTalk(active: boolean, hands: Omit<TalkHands, "listen">): { supported: boolean; state: TalkState; talk: Talk } {
  // The loop is made once. What asking and reading need changes with every render, so it is handed over after each.
  const [talk] = useState(() => createTalk({ ...hands, listen }));
  useEffect(() => {
    talk.use({ ...hands, listen });
  });

  const supported = useSyncExternalStore(noSubscribe, hearingSupported, () => false);
  const state = useSyncExternalStore(talk.subscribe, talk.getState, () => OFF);

  useEffect(() => {
    if (!active) {
      talk.stop();
      return;
    }
    const onHide = () => {
      if (document.visibilityState === "hidden") talk.stop();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", talk.stop);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", talk.stop);
      talk.stop();
    };
  }, [active, talk]);

  return { supported, state, talk };
}
