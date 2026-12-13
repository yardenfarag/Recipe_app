import { withSaveLimit } from './saveLimit';

/**
 * Data that changes on screen the moment someone taps, while the server catches up (PIN-199, ADR 037).
 *
 * The store keeps what the server last said, and the changes it hasn't taken yet. What is shown is always the second
 * laid over the first. So:
 * - a change that fails is simply taken away again: changes made before or after it stay;
 * - a read that lands while a change is on its way can't undo it on screen;
 * - changes to the same thing are sent one after another (`lane`), so tick, untick ends unticked.
 */
export type OptimisticChange<State, Saved> = {
  /**
   * What the change does on screen. It runs again whenever the data under it is replaced, so it must say the result
   * ("checked: true"), not a step ("flip it"), and must not make new ids or dates itself.
   */
  apply: (state: State) => State;
  /** Sends it to the server. Not retried: if it throws, the change is undone and `change` throws the same error. */
  save: () => Promise<Saved>;
  /**
   * Lays the server's answer over the change: the saved row with the server's own values. `without` is the data
   * without the change, for when the answer replaces it altogether.
   */
  settle?: (state: State, saved: Saved, without: State) => State;
  /** Saves in the same lane wait for each other. Without a lane, it waits for every earlier save, and later ones for it. */
  lane?: string;
  /** How long the save may take before it counts as failed. */
  limitMs?: number;
};

export type OptimisticStore<State> = {
  /** What to show. */
  get: () => State;
  subscribe: (listener: () => void) => () => void;
  /** Shows the change now and saves it. Rejects, with the change undone, when the save fails. */
  change: <Saved>(change: OptimisticChange<State, Saved>) => Promise<Saved>;
  /** Replaces what is under the changes with a fresh read. A failed read keeps what is there, and throws. */
  read: (load: () => Promise<State>) => Promise<void>;
  /** The same, for data someone else has just read. */
  replace: (state: State) => void;
};

type Edit<State> = {
  apply: (state: State) => State;
  /** When the server took it, on the store's own clock. Infinity while it is on its way. */
  landedAt: number;
};

export function createOptimisticStore<State>(initial: State): OptimisticStore<State> {
  let base = initial;
  let shown = initial;
  let edits: Edit<State>[] = [];
  let clock = 0;
  let readCount = 0;
  let lastLandedRead = 0;
  let readsRunning = 0;
  const listeners = new Set<() => void>();
  const lanes = new Map<string, Promise<unknown>>();
  let everyLane: Promise<unknown> = Promise.resolve();

  function show(): void {
    // Landed edits are only kept for reads that started before they landed.
    if (readsRunning === 0) edits = edits.filter((edit) => edit.landedAt === Infinity);
    const next = edits.reduce<State>((state, edit) => (edit.landedAt === Infinity ? edit.apply(state) : state), base);
    if (Object.is(next, shown)) return;
    shown = next;
    for (const listener of [...listeners]) listener();
  }

  function inLane<T>(lane: string | undefined, task: () => Promise<T>): Promise<T> {
    const before = lane === undefined ? Promise.all([everyLane, ...lanes.values()]) : (lanes.get(lane) ?? everyLane);
    const run = before.then(task);
    const done = run.then(
      () => undefined,
      () => undefined,
    );
    if (lane === undefined) {
      everyLane = done;
      lanes.clear();
    } else {
      lanes.set(lane, done);
      void done.then(() => {
        if (lanes.get(lane) === done) lanes.delete(lane);
      });
    }
    return run;
  }

  return {
    get: () => shown,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async change({ apply, save, settle, lane, limitMs }) {
      const edit: Edit<State> = { apply, landedAt: Infinity };
      edits = [...edits, edit];
      show();
      try {
        const saved = await inLane(lane, () => withSaveLimit(save, limitMs));
        if (settle) edit.apply = (state) => settle(apply(state), saved, state);
        edit.landedAt = ++clock;
        base = edit.apply(base);
        show();
        return saved;
      } catch (err) {
        edits = edits.filter((other) => other !== edit);
        show();
        throw err;
      }
    },
    async read(load) {
      const id = ++readCount;
      const startedAt = clock;
      readsRunning += 1;
      try {
        const state = await load();
        // A read that started later has already answered: this one is older news.
        if (id < lastLandedRead) return;
        lastLandedRead = id;
        base = edits.reduce<State>(
          (next, edit) => (edit.landedAt !== Infinity && edit.landedAt > startedAt ? edit.apply(next) : next),
          state,
        );
      } finally {
        readsRunning -= 1;
        show();
      }
    },
    replace(state) {
      lastLandedRead = ++readCount;
      base = state;
      show();
    },
  };
}
