"use client";

import { useEffect, useState } from "react";

import { createAnswerVoice, type AnswerVoice, type ClipPlayer } from "@shared/lib/recipeChat/answerVoice";
import { fetchAnswerSpeech, type ChatFetch } from "@shared/lib/recipeChat/api";

const browserFetch: ChatFetch = (url, init) => fetch(url, init);

/**
 * How long a clip may take to arrive. A typical answer is here in about two seconds; after this long the connection is
 * stuck, and a cook with their hands full must not be left in silence: the device's voice reads.
 */
const CLIP_WAIT_MS = 8_000;

/** A WAV file with no sound in it. Playing it from a tap is what lets Safari play the real clip a moment later. */
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

/** One audio element for every clip: a browser that let it play once lets it play again. */
function createClipPlayer(): ClipPlayer & { prime(): void } {
  let audio: HTMLAudioElement | null = null;
  let url: string | null = null;
  /** Goes up with every clip and every stop, so an old clip's late news is told apart from the current one's. */
  let turn = 0;

  const element = () => {
    audio ??= new Audio();
    return audio;
  };
  const release = () => {
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
    }
    if (url) URL.revokeObjectURL(url);
    url = null;
  };

  return {
    play(clip, { onDone, onError }) {
      const player = element();
      release();
      turn += 1;
      const mine = turn;
      const failed = () => {
        if (mine !== turn) return;
        turn += 1;
        release();
        onError();
      };
      url = URL.createObjectURL(new Blob([clip], { type: "audio/mpeg" }));
      player.onended = () => {
        if (mine !== turn) return;
        turn += 1;
        release();
        onDone();
      };
      player.onerror = failed;
      player.src = url;
      // Refused (no tap yet, or a format the browser can't play): the device's voice takes over.
      player.play().catch(failed);
    },
    stop() {
      turn += 1;
      release();
      audio?.pause();
    },
    prime() {
      const player = element();
      // Something is playing or about to: leave it.
      if (url || !player.paused) return;
      player.src = SILENCE;
      player.play().catch(() => undefined);
    },
  };
}

export type WebAnswerVoice = AnswerVoice & {
  /** Call from the tap that will lead to an answer being read (the speaker button, the microphone). */
  prime(): void;
};

/**
 * Pinchat's own voice in the browser: the server makes the sound, an audio element plays it. Null on the server and in
 * a browser without one. Reading stops when `active` turns off (the panel closed), when the tab is hidden and on
 * unmount.
 */
export function useAnswerVoice(active: boolean): WebAnswerVoice | null {
  const [voice] = useState<WebAnswerVoice | null>(() => {
    if (typeof window === "undefined" || typeof Audio === "undefined" || typeof URL.createObjectURL !== "function") return null;
    const player = createClipPlayer();
    const made = createAnswerVoice({
      fetchClip: (answer, signal) => {
        if (!answer.ticket) return Promise.resolve("never");
        const patience = new AbortController();
        const giveUp = () => patience.abort();
        signal.addEventListener("abort", giveUp, { once: true });
        const timer = setTimeout(giveUp, CLIP_WAIT_MS);
        return fetchAnswerSpeech(browserFetch, { ticket: answer.ticket, answer: answer.answer, language: answer.language }, patience.signal).finally(() => {
          clearTimeout(timer);
          signal.removeEventListener("abort", giveUp);
        });
      },
      player,
    });
    return { ...made, prime: player.prime };
  });

  useEffect(() => {
    if (!voice) return;
    if (!active) {
      voice.stop();
      return;
    }
    const onHide = () => {
      if (document.visibilityState === "hidden") voice.stop();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", voice.stop);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", voice.stop);
      voice.stop();
    };
  }, [active, voice]);

  return voice;
}
