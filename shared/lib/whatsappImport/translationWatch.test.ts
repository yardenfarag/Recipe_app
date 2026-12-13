import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GIVE_UP_MS, HOLD_MS, watchTranslations } from './translationWatch';

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../supabase/recipeTranslations', () => ({ fetchRecipeTranslationsForLanguage: mocks.fetch }));

const recipe = (id: string, title = 'Lentil soup') => ({
  id,
  title,
  source_language: 'en',
  ingredients: [{ name: 'lentils', quantity: 1, unit: 'cup' }],
  instructions: [{ step: 1, text: 'Cook.' }],
});
const hebrew = { title: 'מרק עדשים', ingredients: [], instructions: [] };

/** Whether a promise has settled, without waiting for it. */
function watched(promise: Promise<void>) {
  const state = { done: false };
  void promise.then(() => {
    state.done = true;
  });
  return state;
}

describe('watchTranslations', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.fetch.mockReset().mockResolvedValue({});
  });
  afterEach(() => vi.useRealTimers());

  it('reports each translation as it lands, and settles when the last is there', async () => {
    const onTranslated = vi.fn();
    const watch = watchTranslations({ language: 'he', onTranslated });
    watch.add(recipe('a'));
    watch.add(recipe('b'));
    const settled = watched(watch.settled());

    mocks.fetch.mockResolvedValueOnce({ a: hebrew });
    await vi.advanceTimersByTimeAsync(2000);
    expect(mocks.fetch).toHaveBeenLastCalledWith('he', ['a', 'b']);
    expect(onTranslated).toHaveBeenCalledWith(recipe('a'), hebrew);
    expect(settled.done).toBe(false);

    mocks.fetch.mockResolvedValueOnce({ b: hebrew });
    await vi.advanceTimersByTimeAsync(2000);
    expect(mocks.fetch).toHaveBeenLastCalledWith('he', ['b']);
    expect(onTranslated).toHaveBeenCalledTimes(2);
    expect(settled.done).toBe(true);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("doesn't wait for a recipe already in the app language", async () => {
    const watch = watchTranslations({ language: 'he', onTranslated: vi.fn() });
    watch.add(recipe('a', 'מרק עדשים'));
    await watch.settled();
    await vi.advanceTimersByTimeAsync(5000);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('stops holding the import up after a while, still reports a late one, then gives up', async () => {
    const onTranslated = vi.fn();
    const watch = watchTranslations({ language: 'he', onTranslated });
    watch.add(recipe('late'));
    watch.add(recipe('never'));
    const settled = watched(watch.settled());
    await vi.advanceTimersByTimeAsync(HOLD_MS - 2000);
    expect(settled.done).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(settled.done).toBe(true);

    mocks.fetch.mockResolvedValueOnce({ late: hebrew });
    await vi.advanceTimersByTimeAsync(2000);
    expect(onTranslated).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(GIVE_UP_MS);
    const asked = mocks.fetch.mock.calls.length;
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS);
    expect(mocks.fetch).toHaveBeenCalledTimes(asked);
  });

  it('asks again after a failed read, and lets Stop end the wait', async () => {
    const onTranslated = vi.fn();
    const watch = watchTranslations({ language: 'he', onTranslated });
    watch.add(recipe('a'));
    const controller = new AbortController();
    const settled = watched(watch.settled(controller.signal));
    mocks.fetch.mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(2000);
    expect(settled.done).toBe(false);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled.done).toBe(true);

    mocks.fetch.mockResolvedValueOnce({ a: hebrew });
    await vi.advanceTimersByTimeAsync(2000);
    expect(onTranslated).toHaveBeenCalledTimes(1);
  });
});
