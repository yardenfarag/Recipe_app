/**
 * In-memory queue for interaction events (screen views, taps, auth events and saved settings).
 *
 * Logging must never slow the UI: `push` is a synchronous array append, no
 * React state, no storage, no network. Events go out in batches, either after
 * `flushDelayMs` of quiet or as soon as `batchSize` are waiting. A failed send
 * puts the batch back once, then drops it. The queue is capped so a dead
 * network can't grow memory.
 *
 * Both apps use it: the mobile app in src/lib/interactionLog.ts, the web app
 * in web/lib/activity/activityLog.ts (ADR 020).
 */

export type InteractionKind = 'screen' | 'tap' | 'auth' | 'setting';

export type InteractionEvent = {
  kind: InteractionKind;
  name: string;
  screen: string | null;
  at: string;
  properties?: Record<string, string | number | boolean>;
};

export type SendBatch = (sessionId: string, events: InteractionEvent[]) => Promise<void>;

export type InteractionQueueOptions = {
  send: SendBatch;
  newSessionId: () => string;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  batchSize?: number;
  maxQueued?: number;
  flushDelayMs?: number;
  /** A send that has not settled after this long counts as failed (and is retried once). */
  sendTimeoutMs?: number;
  /** A new session starts when the app comes back after this long away. */
  sessionIdleMs?: number;
};

// Same character set the database accepts (interaction_events.name).
const NAME_PATTERN = /^[A-Za-z0-9_.:/()[\]-]{1,120}$/;

/** A random UUID for a session id (or a visitor id), with a fallback for runtimes without `crypto.randomUUID`. */
export function newSessionId(): string {
  const cryptoObj = globalThis.crypto as { randomUUID?: () => string } | undefined;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID();
  // RFC 4122 v4 shape.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function sanitizeEventName(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_.:/()[\]-]/g, '_').slice(0, 120);
  return NAME_PATTERN.test(cleaned) ? cleaned : 'unnamed';
}

export function createInteractionQueue(options: InteractionQueueOptions) {
  const {
    send,
    newSessionId,
    now = Date.now,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    batchSize = 50,
    maxQueued = 500,
    flushDelayMs = 10_000,
    sendTimeoutMs = 15_000,
    sessionIdleMs = 30 * 60_000,
  } = options;

  let queue: (InteractionEvent & { retried?: boolean })[] = [];
  let sessionId = newSessionId();
  let currentScreen: string | null = null;
  let timer: unknown = null;
  let inFlight: Promise<void> | null = null;
  let backgroundedAt: number | null = null;

  function schedule() {
    if (timer !== null || inFlight) return;
    timer = setTimer(() => {
      timer = null;
      void flush();
    }, flushDelayMs);
  }

  function enqueue(event: InteractionEvent) {
    queue.push(event);
    if (queue.length > maxQueued) queue.splice(0, queue.length - maxQueued);
    if (queue.length >= batchSize) void flush();
    else schedule();
  }

  async function flush(): Promise<void> {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    if (inFlight) return inFlight;
    if (queue.length === 0) return;

    const batch = queue.splice(0, batchSize);
    const batchSession = sessionId;
    inFlight = (async () => {
      let timeout: unknown = null;
      try {
        // A send that never settles (iOS sometimes loses the answer, PIN-204) counts as failed, so logging goes on.
        await Promise.race([
          send(batchSession, batch),
          new Promise<never>((_, reject) => {
            timeout = setTimer(() => reject(new Error('interaction send timed out')), sendTimeoutMs);
          }),
        ]);
      } catch {
        const retry = batch.filter((event) => !event.retried).map((e) => ({ ...e, retried: true }));
        queue = [...retry, ...queue].slice(-maxQueued);
      } finally {
        if (timeout !== null) clearTimer(timeout);
        inFlight = null;
      }
    })();
    await inFlight;
    if (queue.length >= batchSize) void flush();
    else if (queue.length > 0) schedule();
  }

  function screen(route: string) {
    const name = sanitizeEventName(route);
    if (name === currentScreen) return;
    currentScreen = name;
    enqueue({ kind: 'screen', name, screen: null, at: new Date(now()).toISOString() });
  }

  return {
    /** Records a screen view. Repeats of the same screen are ignored. */
    screen,
    tap(id: string, properties?: InteractionEvent['properties']) {
      enqueue({
        kind: 'tap',
        name: sanitizeEventName(id),
        screen: currentScreen,
        at: new Date(now()).toISOString(),
        ...(properties ? { properties } : null),
      });
    },
    /** Login, signup, logout and their failures. */
    auth(name: string, properties?: InteractionEvent['properties']) {
      enqueue({
        kind: 'auth',
        name: sanitizeEventName(name),
        screen: currentScreen,
        at: new Date(now()).toISOString(),
        ...(properties ? { properties } : null),
      });
    },
    /**
     * A choice the person saved: `setting('theme', 'dark')`, `setting('haptics', false)`. The value is a fixed id, a
     * number or a switch, never something they typed. The admin People page shows it in their flow (shared/lib/userFlow.ts).
     */
    setting(name: string, value?: string | number | boolean) {
      enqueue({
        kind: 'setting',
        name: sanitizeEventName(name),
        screen: currentScreen,
        at: new Date(now()).toISOString(),
        ...(value === undefined ? null : { properties: { value } }),
      });
    },
    flush,
    /** Call when the app goes to the background: sends what's waiting now. */
    onBackground() {
      backgroundedAt = now();
      void flush();
    },
    onForeground() {
      if (backgroundedAt !== null && now() - backgroundedAt >= sessionIdleMs) {
        sessionId = newSessionId();
        const last = currentScreen;
        currentScreen = null;
        if (last) screen(last);
      }
      backgroundedAt = null;
    },
    get sessionId() {
      return sessionId;
    },
    get size() {
      return queue.length;
    },
  };
}

export type InteractionQueue = ReturnType<typeof createInteractionQueue>;
