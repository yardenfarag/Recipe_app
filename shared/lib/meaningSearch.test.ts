import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMeaningSearch, TYPING_PAUSE_MS } from './meaningSearch';
import { SearchLimitError } from './supabase/searchLibrary';

vi.mock('./supabase/client', () => ({ supabase: {} }));

const hit = (id: string) => [{ id, score: 0.5 }];

describe('createMeaningSearch', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const pause = () => vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS);

  it('asks once, when the cook stops typing', async () => {
    const ask = vi.fn(async (query: string) => hit(query));
    const search = createMeaningSearch(ask);
    for (const text of ['creamy c', 'creamy ch', 'creamy chick']) {
      search.search(text);
      await vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS - 1);
    }
    expect(ask).not.toHaveBeenCalled();
    expect(search.getState().searching).toBe(true);
    await pause();
    expect(ask.mock.calls.map(([query]) => query)).toEqual(['creamy chick']);
    expect(search.getState()).toEqual({ query: 'creamy chick', hits: hit('creamy chick'), searching: false });
  });

  it('drops an answer that comes after the cook typed on', async () => {
    const answers: Record<string, (hits: ReturnType<typeof hit>) => void> = {};
    const signals: AbortSignal[] = [];
    const search = createMeaningSearch((query, signal) => {
      signals.push(signal);
      return new Promise((resolve) => (answers[query] = resolve));
    });
    search.search('red soup');
    await pause();
    search.search('cold salad');
    await pause();
    expect(signals[0].aborted).toBe(true);
    answers['cold salad'](hit('new'));
    answers['red soup'](hit('old'));
    await vi.advanceTimersByTimeAsync(0);
    expect(search.getState().hits).toEqual(hit('new'));
  });

  it('keeps the last answer on screen while typing on, not for another search', async () => {
    const search = createMeaningSearch(async (query) => hit(query));
    search.search('warm soup');
    await pause();
    search.search('warm soup with');
    expect(search.getState()).toMatchObject({ hits: hit('warm soup'), searching: true });
    search.search('cake for kids');
    expect(search.getState()).toMatchObject({ hits: null, searching: true });
    search.search(null);
    expect(search.getState()).toEqual({ query: null, hits: null, searching: false });
  });

  it('remembers an answer for a while', async () => {
    let time = 0;
    const ask = vi.fn(async (query: string) => hit(query));
    const search = createMeaningSearch(ask, () => time);
    const look = async (query: string | null) => {
      search.search(query);
      await pause();
    };
    await look('warm soup');
    await look(null);
    search.search('warm soup');
    expect(search.getState()).toMatchObject({ hits: hit('warm soup'), searching: false });
    time = 6 * 60_000;
    await look(null);
    await look('warm soup');
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('is quiet when it fails, and tries again for the next search', async () => {
    const ask = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(hit('b'));
    const search = createMeaningSearch(ask);
    search.search('warm soup');
    await pause();
    expect(search.getState()).toEqual({ query: 'warm soup', hits: null, searching: false });
    search.search('cold soup');
    await pause();
    expect(search.getState().hits).toEqual(hit('b'));
  });

  it('stops asking for a while once the daily limit is reached', async () => {
    let time = 0;
    const ask = vi.fn().mockRejectedValue(new SearchLimitError('daily_limit'));
    const search = createMeaningSearch(ask, () => time);
    search.search('warm soup');
    await pause();
    search.search('cold soup');
    expect(search.getState()).toMatchObject({ hits: null, searching: false });
    await pause();
    expect(ask).toHaveBeenCalledTimes(1);
    time = 31 * 60_000;
    search.search('red soup');
    await pause();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('can be stopped and used again', async () => {
    const ask = vi.fn(async (query: string) => hit(query));
    const search = createMeaningSearch(ask);
    search.search('warm soup');
    search.stop();
    await pause();
    expect(ask).not.toHaveBeenCalled();
    search.search('warm soup');
    await pause();
    expect(search.getState().hits).toEqual(hit('warm soup'));
  });
});
