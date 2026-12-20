/**
 * One recipe's Pinchat conversation, for one signed-in cook (PIN-245, ADR 046): what the panel shows and everything
 * it can do. Both apps use this; each wraps it in a hook and passes its own `fetch` and storage.
 *
 * The photo of a question is held here in memory only: for "Try again" and for a report the cook ticks it into. The
 * conversation kept on the device has a small picture of it, never the photo.
 */
import { newId as randomId } from '../newId';
import { askChat, type ChatFetch, type ChatRefusal, type OnRecipe, openChat, reportAnswer, voteOnAnswer } from './api';
import { chatHistory, type ChatMessage, isBusy, leftAfter, newChatMessage, withChatEvent, withStreamEnded } from './conversation';
import { type ChatStorage, hasSeenChatNotice, loadConversation, markChatNoticeSeen, saveConversation, sweepConversations } from './store';
import type { ChatLeft, RecipeRef } from './types';

export type ChatState = {
  /** The conversation kept on the device has been read. Until then the panel shows its outline. */
  ready: boolean;
  /** The cook has read "Before you ask" on this device. Nothing is sent to an AI before that. */
  noticeSeen: boolean;
  messages: ChatMessage[];
  /** Questions left today. Undefined until the server has said; null for no limit. */
  left: ChatLeft | undefined;
  /** Questions written for this recipe. Null until they arrive: the panel shows the general ones. */
  suggestions: string[] | null;
  /** Pinchat can't be used here at all: the switch is off for this cook, or the recipe is gone. */
  blocked: 'not_enabled' | 'recipe_not_found' | null;
  /** When today's count starts again, once the server has refused a question for the limit. */
  resetsAt: string | null;
};

export type AskContext = OnRecipe & { servings: number | null; step: number | null };

export type ChatPhotoInput = { base64: string; thumbnail: string | null };

/** `dropped`: the cook stopped it before a word came, so the question goes back to the box. */
export type AskOutcome = 'sent' | 'dropped' | 'busy';

export interface ChatController {
  getState(): ChatState;
  subscribe(listener: () => void): () => void;
  /** The panel opened: read the kept conversation, then (once the notice was read) ask the server what is left. */
  open(context: OnRecipe): Promise<void>;
  acceptNotice(context: OnRecipe): Promise<void>;
  ask(question: string, photo: ChatPhotoInput | null, context: AskContext): Promise<AskOutcome>;
  /** Stops the answer being written. What was already said stays. */
  stop(): void;
  /** Asks a failed question again, with its photo if it had one. */
  retry(messageId: string, context: AskContext): Promise<AskOutcome>;
  vote(messageId: string, vote: 'up' | 'down'): Promise<boolean>;
  /** Whether the photo of this question is still here to go with a report. */
  hasPhotoFor(messageId: string): boolean;
  report(messageId: string, input: { note: string; includePhoto: boolean }): Promise<boolean>;
  startOver(): Promise<void>;
  /** The page is going away: stop what is running. The kept conversation stays, and the controller can be used again. */
  dispose(): void;
}

/** With no word from the server for this long, the question failed. */
const SILENCE_MS = 45_000;

export function createChatController(options: {
  fetch: ChatFetch;
  storage: ChatStorage;
  userId: string;
  recipe: RecipeRef;
  now?: () => number;
  newId?: () => string;
  silenceMs?: number;
}): ChatController {
  const { storage, userId, recipe } = options;
  const now = options.now ?? Date.now;
  const newId = options.newId ?? randomId;
  const silenceMs = options.silenceMs ?? SILENCE_MS;

  let state: ChatState = { ready: false, noticeSeen: false, messages: [], left: undefined, suggestions: null, blocked: null, resetsAt: null };
  const listeners = new Set<() => void>();
  const photos = new Map<string, string>();
  let running: { id: string; abort: AbortController; stopped: boolean } | null = null;
  let opening: Promise<void> | null = null;
  let asked = false;

  const set = (patch: Partial<ChatState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const setMessage = (id: string, change: (message: ChatMessage) => ChatMessage | null) => {
    set({ messages: state.messages.flatMap((message) => (message.id === id ? (change(message) ?? []) : [message])) });
  };
  const keep = () => saveConversation(storage, userId, recipe, state.messages, now());

  async function greet(context: OnRecipe) {
    if (asked) return;
    asked = true;
    const result = await openChat(options.fetch, context);
    if (result.ok) {
      set({ suggestions: result.suggestions, left: result.left, blocked: null });
    } else if (result.code === 'not_enabled' || result.code === 'recipe_not_found') {
      set({ blocked: result.code });
    } else {
      // Not known: the general questions stay, and the first question finds out what is left.
      asked = false;
    }
  }

  async function run(question: string, photo: ChatPhotoInput | null, context: AskContext): Promise<AskOutcome> {
    if (isBusy(state.messages) || running) return 'busy';
    const id = newId();
    const message = newChatMessage({ id, at: now(), question, thumbnail: photo?.thumbnail ?? null, hasPhoto: photo != null, step: context.step });
    if (photo) photos.set(id, photo.base64);
    const history = chatHistory(state.messages);
    const abort = new AbortController();
    const mine = { id, abort, stopped: false };
    running = mine;
    set({ messages: [...state.messages, message] });

    let silent = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const listen = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        silent = true;
        abort.abort();
      }, silenceMs);
    };
    listen();

    const end = await askChat(
      options.fetch,
      { recipe: context.recipe, language: context.language, view: context.view, question, photo: photo?.base64 ?? null, servings: context.servings, step: context.step, history },
      {
        signal: abort.signal,
        onEvent(event) {
          listen();
          setMessage(id, (current) => withChatEvent(current, event));
          const left = leftAfter(event, state.left);
          if (left !== state.left) set({ left });
        },
      },
    );
    if (timer) clearTimeout(timer);
    if (running === mine) running = null;

    let outcome: AskOutcome = 'sent';
    if (!end.ok && (end.code === 'daily_limit' || end.code === 'photo_limit')) {
      set({ left: end.left ?? state.left, resetsAt: end.resetsAt ?? null });
    }
    if (!end.ok && (end.code === 'not_enabled' || end.code === 'recipe_not_found')) set({ blocked: end.code });

    // Stopped by the cook: no failure to show. Anything else that ended without an answer is one.
    const problem: ChatRefusal | null = mine.stopped && !silent ? null : end.ok ? 'failed' : silent ? 'failed' : end.code;
    const before = state.messages.find((item) => item.id === id);
    if (before) {
      const after = withStreamEnded(before, problem);
      if (!after) {
        outcome = 'dropped';
        photos.delete(id);
      }
      setMessage(id, () => after);
    }
    await keep();
    return outcome;
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    open(context) {
      opening ??= (async () => {
        await sweepConversations(storage, now());
        const [messages, noticeSeen] = await Promise.all([loadConversation(storage, userId, recipe, now()), hasSeenChatNotice(storage, userId)]);
        // A question asked while this was read stays in front.
        set({ ready: true, noticeSeen, messages: state.messages.length > 0 ? state.messages : messages });
      })();
      return opening.then(() => (state.noticeSeen ? greet(context) : undefined));
    },

    async acceptNotice(context) {
      set({ noticeSeen: true });
      await markChatNoticeSeen(storage, userId);
      await greet(context);
    },

    ask(question, photo, context) {
      return run(question.trim(), photo, context);
    },

    stop() {
      if (!running) return;
      running.stopped = true;
      running.abort.abort();
    },

    retry(messageId, context) {
      const failed = state.messages.find((message) => message.id === messageId && message.phase === 'failed');
      if (!failed || running) return Promise.resolve('busy');
      const base64 = photos.get(messageId);
      // A photo question whose photo is gone (the page was reloaded) can't be asked again as it was.
      if (failed.photo && !base64) return Promise.resolve('busy');
      photos.delete(messageId);
      set({ messages: state.messages.filter((message) => message.id !== messageId) });
      return run(failed.question, base64 ? { base64, thumbnail: failed.photo?.thumbnail ?? null } : null, context);
    },

    async vote(messageId, vote) {
      const message = state.messages.find((item) => item.id === messageId);
      if (!message?.ticket || message.vote === vote) return true;
      const before = message.vote;
      setMessage(messageId, (current) => ({ ...current, vote }));
      const saved = await voteOnAnswer(options.fetch, message.ticket, vote);
      if (!saved) setMessage(messageId, (current) => ({ ...current, vote: before }));
      await keep();
      return saved;
    },

    hasPhotoFor: (messageId) => photos.has(messageId),

    async report(messageId, input) {
      const message = state.messages.find((item) => item.id === messageId);
      if (!message?.ticket || message.reported) return false;
      const sent = await reportAnswer(options.fetch, {
        ticket: message.ticket,
        recipe,
        question: message.question,
        answer: message.text,
        note: input.note.trim(),
        photo: input.includePhoto ? (photos.get(messageId) ?? null) : null,
      });
      if (sent) {
        setMessage(messageId, (current) => ({ ...current, reported: true }));
        await keep();
      }
      return sent;
    },

    async startOver() {
      if (running) {
        running.stopped = true;
        running.abort.abort();
        running = null;
      }
      photos.clear();
      set({ messages: [] });
      await keep();
    },

    dispose() {
      if (running) {
        running.stopped = true;
        running.abort.abort();
      }
    },
  };
}
