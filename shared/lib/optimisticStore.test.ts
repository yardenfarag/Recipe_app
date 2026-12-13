import { describe, expect, it, vi } from 'vitest';

import { createOptimisticStore } from './optimisticStore';

type Row = { id: string; on: boolean };
const rows = (...ids: string[]): Row[] => ids.map((id) => ({ id, on: false }));

/** A save the test answers itself. */
function answer<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { save: vi.fn(() => promise), resolve, reject };
}
const turn = (id: string, on: boolean) => (state: Row[]) => state.map((row) => (row.id === id ? { ...row, on } : row));
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createOptimisticStore', () => {
  it('shows a change before it is saved, and keeps it after', async () => {
    const store = createOptimisticStore(rows('a'));
    const heard = vi.fn();
    store.subscribe(heard);
    const server = answer();
    const change = store.change({ apply: turn('a', true), save: server.save });
    expect(store.get()).toEqual([{ id: 'a', on: true }]);
    expect(heard).toHaveBeenCalledTimes(1);
    server.resolve();
    await change;
    expect(store.get()).toEqual([{ id: 'a', on: true }]);
  });

  it('undoes only the change that failed', async () => {
    const store = createOptimisticStore(rows('a', 'b'));
    const first = answer();
    const second = answer();
    const a = store.change({ lane: 'a', apply: turn('a', true), save: first.save });
    const b = store.change({ lane: 'b', apply: turn('b', true), save: second.save });
    second.resolve();
    await b;
    first.reject(new Error('no'));
    await expect(a).rejects.toThrow('no');
    expect(store.get()).toEqual([
      { id: 'a', on: false },
      { id: 'b', on: true },
    ]);
  });

  it('gives up on a save that never gets an answer, so later ones still go out', async () => {
    vi.useFakeTimers();
    try {
      const store = createOptimisticStore(rows('a', 'b'));
      const lost = store.change({ lane: 'a', apply: turn('a', true), save: () => new Promise<void>(() => undefined) });
      const failed = expect(lost).rejects.toThrow('timed out');
      const next = vi.fn(async () => undefined);
      const later = store.change({ apply: turn('b', true), save: next });
      await vi.advanceTimersByTimeAsync(29_000);
      expect(next).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);
      await failed;
      await later;
      expect(store.get()).toEqual([
        { id: 'a', on: false },
        { id: 'b', on: true },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends two taps on the same thing in order, and ends on the last', async () => {
    const store = createOptimisticStore(rows('a'));
    const on = answer();
    const off = answer();
    const first = store.change({ lane: 'a', apply: turn('a', true), save: on.save });
    const second = store.change({ lane: 'a', apply: turn('a', false), save: off.save });
    await settled();
    expect(on.save).toHaveBeenCalled();
    expect(off.save).not.toHaveBeenCalled();
    on.resolve();
    await first;
    expect(store.get()[0].on).toBe(false);
    await settled();
    expect(off.save).toHaveBeenCalled();
    off.resolve();
    await second;
    expect(store.get()[0].on).toBe(false);
  });

  it('keeps the newer tap when the older one fails', async () => {
    const store = createOptimisticStore(rows('a'));
    const on = answer();
    const off = answer();
    const first = store.change({ lane: 'a', apply: turn('a', true), save: on.save });
    const second = store.change({ lane: 'a', apply: turn('a', false), save: off.save });
    on.reject(new Error('no'));
    await expect(first).rejects.toThrow();
    expect(store.get()[0].on).toBe(false);
    off.resolve();
    await second;
    expect(store.get()[0].on).toBe(false);
  });

  it('a change without a lane waits for the ones before it, and holds the ones after it', async () => {
    const store = createOptimisticStore(rows('a', 'b'));
    const tick = answer();
    const clear = answer();
    const later = answer();
    void store.change({ lane: 'a', apply: turn('a', true), save: tick.save });
    void store.change({ apply: () => [], save: clear.save });
    void store.change({ lane: 'b', apply: (s) => s, save: later.save });
    await settled();
    expect(clear.save).not.toHaveBeenCalled();
    tick.resolve();
    await settled();
    expect(clear.save).toHaveBeenCalled();
    expect(later.save).not.toHaveBeenCalled();
    clear.resolve();
    await settled();
    expect(later.save).toHaveBeenCalled();
  });

  it('a read that lands while a change is on its way does not undo it', async () => {
    const store = createOptimisticStore(rows('a'));
    const server = answer();
    const change = store.change({ apply: turn('a', true), save: server.save });
    await store.read(async () => rows('a', 'new'));
    expect(store.get()).toEqual([
      { id: 'a', on: true },
      { id: 'new', on: false },
    ]);
    server.reject(new Error('no'));
    await expect(change).rejects.toThrow();
    expect(store.get()).toEqual(rows('a', 'new'));
  });

  it('a read that started before a change was saved, and lands after, does not bring the old value back', async () => {
    const store = createOptimisticStore(rows('a'));
    const old = answer<Row[]>();
    const server = answer();
    const change = store.change({ apply: turn('a', true), save: server.save });
    const read = store.read(old.save);
    server.resolve();
    await change;
    old.resolve(rows('a'));
    await read;
    expect(store.get()[0].on).toBe(true);
    // The next read is the truth again.
    await store.read(async () => rows('a'));
    expect(store.get()[0].on).toBe(false);
  });

  it('drops a read that was overtaken by a newer one', async () => {
    const store = createOptimisticStore(rows());
    const slow = answer<Row[]>();
    const first = store.read(slow.save);
    await store.read(async () => rows('new'));
    slow.resolve(rows('old'));
    await first;
    expect(store.get()).toEqual(rows('new'));
  });

  it('keeps what is there when a read fails', async () => {
    const store = createOptimisticStore(rows('a'));
    await expect(store.read(() => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
    expect(store.get()).toEqual(rows('a'));
  });

  it("lays the server's answer over the change", async () => {
    const store = createOptimisticStore<Row[]>([]);
    await store.change({
      apply: (state) => [...state, { id: 'temp', on: false }],
      save: async () => 'real',
      settle: (state, id) => state.map((row) => (row.id === 'temp' ? { ...row, id } : row)),
    });
    expect(store.get()).toEqual([{ id: 'real', on: false }]);
  });
});
