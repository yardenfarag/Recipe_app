import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchHubCards, fetchHubPeek, fetchSavedHubCards, withCardTitles } from './cookingHub';

const mocks = vi.hoisted(() => {
  const countQuery = {
    eq: vi.fn(),
    ilike: vi.fn(),
    overlaps: vi.fn(),
    then: vi.fn(),
  };
  countQuery.eq.mockReturnValue(countQuery);
  countQuery.ilike.mockReturnValue(countQuery);
  countQuery.overlaps.mockReturnValue(countQuery);
  const select = vi.fn(() => countQuery);
  const from = vi.fn(() => ({ select }));
  const rpc = vi.fn();
  const countRpc = vi.fn();
  return { countQuery, select, from, rpc, countRpc };
});

// hub_cards_count answers on its own mock; every other RPC (the rows) on `rpc`.
vi.mock('./client', () => ({
  supabase: {
    from: mocks.from,
    rpc: (name: string, args: unknown) => (name === 'hub_cards_count' ? mocks.countRpc(args) : mocks.rpc(name, args)),
  },
}));

const titles = vi.hoisted(() => ({ fetchRecipeCardTitles: vi.fn() }));
vi.mock('./recipeCardTranslations', () => titles);

function card(id: string, source_language = 'en') {
  return { id, title: id, ingredients: [], instructions: [], tags: [], save_count: 0, extract_hit_count: 0, source_language };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.countQuery.then.mockImplementation((resolve: (v: unknown) => void) =>
    resolve({ count: 7, error: null }),
  );
  mocks.rpc.mockResolvedValue({ data: [card('a'), card('b'), card('c')], error: null });
  mocks.countRpc.mockResolvedValue({ data: 7, error: null });
});

describe('fetchHubCards', () => {
  it('asks hub_cards_for_cook for the diets, filters and one extra row', async () => {
    const result = await fetchHubCards({
      diets: ['vegan', 'keto'],
      platform: 'youtube',
      search: ' 50%_off pasta ',
      tags: ['quick'],
      sort: 'newest',
      offset: 0,
      limit: 2,
    });

    expect(mocks.rpc).toHaveBeenCalledWith('hub_cards_for_cook', {
      p_diets: ['vegan', 'keto'],
      p_platform: 'youtube',
      p_search: '50off pasta',
      p_tags: ['quick'],
      p_sort: 'newest',
      p_offset: 0,
      p_limit: 3,
      p_allergens: null,
      p_dislikes: null,
      p_allergy_words: null,
      p_dislike_words: null,
    });
    expect(result.cards.map((c) => c.id)).toEqual(['a', 'b']);
    expect(result.hasMore).toBe(true);
    expect(result.total).toBe(7);
    expect(mocks.countRpc).toHaveBeenCalledWith({ p_platform: 'youtube', p_search: '50off pasta', p_tags: ['quick'] });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('counts title matches on a database without hub_cards_count', async () => {
    mocks.countRpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'not found' } });
    const result = await fetchHubCards({ platform: 'youtube', search: 'rice', tags: ['quick'] });
    expect(result.total).toBe(7);
    expect(mocks.countQuery.eq).toHaveBeenCalledWith('platform', 'youtube');
    expect(mocks.countQuery.ilike).toHaveBeenCalledWith('title', '%rice%');
    expect(mocks.countQuery.overlaps).toHaveBeenCalledWith('tags', ['quick']);
  });

  it('throws when hub_cards_count fails for another reason', async () => {
    mocks.countRpc.mockResolvedValue({ data: null, error: new Error('count down') });
    await expect(fetchHubCards()).rejects.toThrow('count down');
  });

  it('sends nulls for no diets, all platforms, no search and no tags', async () => {
    await fetchHubCards({ platform: 'all', diets: [], offset: 40, limit: 40 });
    expect(mocks.rpc).toHaveBeenCalledWith('hub_cards_for_cook', {
      p_diets: null,
      p_platform: null,
      p_search: null,
      p_tags: null,
      p_sort: 'popular',
      p_offset: 40,
      p_limit: 41,
      p_allergens: null,
      p_dislikes: null,
      p_allergy_words: null,
      p_dislike_words: null,
    });
    // Later pages skip the count.
    expect(mocks.countRpc).not.toHaveBeenCalled();
  });

  it('sends the time and diet filters to the list and the count, only when asked for (PIN-226)', async () => {
    await fetchHubCards({ maxMinutes: 30, fitsDiets: ['vegetarian', 'vegan'], minProtein: 30 });
    const filters = { p_max_minutes: 30, p_fits_diets: ['vegetarian', 'vegan'], p_min_protein: 30 };
    expect(mocks.rpc).toHaveBeenCalledWith('hub_cards_for_cook', expect.objectContaining(filters));
    expect(mocks.countRpc).toHaveBeenCalledWith(expect.objectContaining(filters));
  });

  it('fails rather than show unfiltered recipes on a database without those filters', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'not found' } });
    await expect(fetchHubCards({ maxMinutes: 30 })).rejects.toMatchObject({ code: 'PGRST202' });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it('sends the avoid list (PIN-180)', async () => {
    await fetchHubCards({
      avoid: { allergens: ['peanuts'], dislikes: ['onion', 'cilantro'], allergyWords: ['kiwi'], dislikeWords: [] },
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      'hub_cards_for_cook',
      expect.objectContaining({
        p_allergens: ['peanuts'],
        p_dislikes: ['onion', 'cilantro'],
        p_allergy_words: ['kiwi'],
        p_dislike_words: null,
      }),
    );
  });

  it('falls back to the diet-first hub_cards on a database without hub_cards_for_cook', async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'not found' } })
      .mockResolvedValueOnce({ data: [card('a')], error: null });
    const result = await fetchHubCards({ diets: ['halal'], avoid: { allergens: ['milk'], dislikes: [], allergyWords: [], dislikeWords: [] } });
    expect(mocks.rpc).toHaveBeenLastCalledWith('hub_cards', expect.objectContaining({ p_diets: ['halal'] }));
    expect(mocks.rpc.mock.lastCall?.[1]).not.toHaveProperty('p_allergens');
    expect(result.cards.map((c) => c.id)).toEqual(['a']);
  });

  it('throws when hub_cards_for_cook fails', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: new Error('boom') });
    await expect(fetchHubCards()).rejects.toThrow('boom');
  });
});

describe('Hub card titles in the app language (PIN-77)', () => {
  it('gives cards written in another language their translated title, in one query', async () => {
    mocks.rpc.mockResolvedValue({ data: [card('a'), { ...card('b', 'he'), title: 'שקשוקה' }, card('c')], error: null });
    titles.fetchRecipeCardTitles.mockResolvedValue({ a: 'מרק' });
    const result = await fetchHubCards({ language: 'he', limit: 40 });
    expect(titles.fetchRecipeCardTitles).toHaveBeenCalledTimes(1);
    expect(titles.fetchRecipeCardTitles).toHaveBeenCalledWith('he', ['a', 'c']);
    expect(result.cards.map((c) => c.display_title)).toEqual(['מרק', undefined, undefined]);
    // The card as written stays: search and saving use it.
    expect(result.cards[0].title).toBe('a');
  });

  it('asks nothing without a language, or when every card is in it', async () => {
    await fetchHubCards();
    expect(titles.fetchRecipeCardTitles).not.toHaveBeenCalled();
    const cards = [{ ...card('a', 'he'), title: 'שקשוקה' }] as never[];
    expect(await withCardTitles(cards, 'he')).toBe(cards);
    expect(titles.fetchRecipeCardTitles).not.toHaveBeenCalled();
  });

  it('keeps the cards own titles when the titles cannot be read', async () => {
    titles.fetchRecipeCardTitles.mockRejectedValue(new Error('offline'));
    const result = await fetchHubCards({ language: 'he' });
    expect(result.cards.length).toBeGreaterThan(0);
    expect(result.cards.every((c) => c.display_title === undefined)).toBe(true);
  });
});

it('asks about saved cards in parts of 200, the most the database looks at', async () => {
  mocks.rpc.mockImplementation(async (_: string, { p_card_ids }: { p_card_ids: string[] }) => ({ data: p_card_ids.map((id) => ({ card_id: id, recipe_id: `r${id}` })), error: null }));
  const ids = Array.from({ length: 450 }, (_, index) => String(index));
  const found = await fetchSavedHubCards(ids);
  expect(mocks.rpc.mock.calls.map(([, args]) => args.p_card_ids.length)).toEqual([200, 200, 50]);
  expect(found['449']).toBe('r449');
});

describe('fetchHubPeek, the photos on the home page', () => {
  const asking = (answer: unknown) => {
    const query: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const step of ['select', 'not', 'eq', 'order', 'limit']) query[step] = vi.fn(() => query);
    return Object.assign(query, { then: (done: (value: unknown) => void) => done(answer) });
  };

  it('takes them from the list that leaves treats for pets out, and names no column for it (PIN-243)', async () => {
    const query = asking({ data: [{ image_url: 'https://example.com/1.jpg' }, { image_url: 'https://example.com/2.jpg' }], error: null });
    mocks.rpc.mockReturnValue(query);
    expect(await fetchHubPeek()).toEqual({ count: 7, photos: ['https://example.com/1.jpg', 'https://example.com/2.jpg'] });
    expect(mocks.rpc).toHaveBeenCalledWith('hub_cards_for_cook', { p_sort: 'popular', p_limit: 40 });
    expect(mocks.from).not.toHaveBeenCalled();
    // Supabase answers 400 when a function's rows are sorted by a column that isn't selected.
    const selected = String(query.select.mock.calls[0]?.[0]).split(', ');
    for (const [column] of query.order.mock.calls) expect(selected).toContain(column);
    // The web app can go live before the migration: naming the column then would be an error.
    expect(JSON.stringify(Object.values(query).flatMap((step) => ('mock' in step ? step.mock.calls : [])))).not.toContain('treat_for');
  });
});
