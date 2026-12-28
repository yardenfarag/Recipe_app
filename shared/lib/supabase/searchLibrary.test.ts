import { FunctionsHttpError } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';

import { searchLibraryByMeaning, SearchLimitError } from './searchLibrary';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('./client', () => ({ supabase: { functions: { invoke } } }));

const signal = new AbortController().signal;

describe('searchLibraryByMeaning', () => {
  it('gives the recipes found, and nothing it can’t read', async () => {
    invoke.mockResolvedValue({ data: { status: 'ok', hits: [{ id: 'a', score: 0.5 }, { id: 'b' }, null] }, error: null });
    expect(await searchLibraryByMeaning('soup', signal)).toEqual([{ id: 'a', score: 0.5 }]);
    expect(invoke).toHaveBeenCalledWith('search-library', { body: { query: 'soup' }, signal });
    invoke.mockResolvedValue({ data: null, error: null });
    expect(await searchLibraryByMeaning('soup', signal)).toEqual([]);
  });

  it('tells the daily limit from other failures', async () => {
    const answer = (status: number) => ({ data: null, error: new FunctionsHttpError(new Response('{}', { status })) });
    invoke.mockResolvedValue(answer(429));
    await expect(searchLibraryByMeaning('soup', signal)).rejects.toBeInstanceOf(SearchLimitError);
    invoke.mockResolvedValue(answer(503));
    await expect(searchLibraryByMeaning('soup', signal)).rejects.not.toBeInstanceOf(SearchLimitError);
  });
});
