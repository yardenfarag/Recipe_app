import { beforeEach, describe, expect, it, vi } from 'vitest';

const from = vi.hoisted(() => vi.fn());
vi.mock('./client', () => ({ supabase: { from, rpc: vi.fn(), functions: { invoke: vi.fn() } } }));

import { eventMenuUrl, fetchEventCardsById } from './events';

/** A query that takes any filter and answers with these rows. */
const answer = (data: unknown[]) => {
  const query: Record<string, unknown> = { then: (done: (value: unknown) => void) => done({ data, error: null }) };
  for (const step of ['select', 'in', 'eq']) query[step] = () => query;
  return query;
};

const card = { id: '1', title: 'Tomato soup', ingredients: [{ name: 'tomatoes', quantity: 4, unit: '' }], source_language: 'en', servings: 4 };

beforeEach(() => from.mockReset());

describe('the Hub recipes on a menu', () => {
  it('get their titles in the app language, from rows that come without steps', async () => {
    from.mockImplementation((table: string) => answer(table === 'recipe_cards' ? [card] : [{ card_id: '1', title: 'מרק עגבניות' }]));
    expect(await fetchEventCardsById(['1'], 'he')).toEqual([{ ...card, display_title: 'מרק עגבניות' }]);
  });

  it('keep their own titles in their own language', async () => {
    from.mockImplementation(() => answer([card]));
    expect((await fetchEventCardsById(['1'], 'en'))[0]).toMatchObject({ title: 'Tomato soup', display_title: undefined });
    expect(from).toHaveBeenCalledTimes(1);
  });
});

it('makes a link that is safe to paste', () => {
  expect(eventMenuUrl('a b/c')).toMatch(/\/m\/a%20b%2Fc$/);
});
