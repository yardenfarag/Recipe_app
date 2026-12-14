import { beforeEach, describe, expect, it, vi } from 'vitest';

const from = vi.hoisted(() => vi.fn());
vi.mock('./client', () => ({ supabase: { from, rpc: vi.fn(), functions: { invoke: vi.fn() } } }));

import type { EventCard } from '../events/menu';
import { eventMenuUrl, fetchEventCardsById, inLanguage } from './events';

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
    from.mockImplementation((table: string) => answer(table === 'recipe_cards' ? [card] : [{ card_id: '1', title: 'מרק עגבניות', ingredients: [{ name: 'עגבניות' }] }]));
    expect(await fetchEventCardsById(['1'], 'he')).toEqual([{ ...card, display_title: 'מרק עגבניות', app_names: ['עגבניות'] }]);
  });

  it('say so when their ingredients are not known in the app language', async () => {
    from.mockImplementation((table: string) => answer(table === 'recipe_cards' ? [card] : []));
    expect((await fetchEventCardsById(['1'], 'he'))[0].app_names).toBeNull();
  });

  it('ask for many translations in parts: they go in the address', async () => {
    from.mockImplementation(() => answer([]));
    const cards = await inLanguage(Array.from({ length: 250 }, (_, index) => ({ ...card, id: String(index) }) as unknown as EventCard), 'he');
    expect(cards).toHaveLength(250);
    expect(from).toHaveBeenCalledTimes(3);
  });

  it('keep their own titles in their own language', async () => {
    from.mockImplementation(() => answer([card]));
    expect((await fetchEventCardsById(['1'], 'en'))[0]).toMatchObject({ title: 'Tomato soup', display_title: undefined, app_names: [] });
    expect(from).toHaveBeenCalledTimes(1);
  });
});

it('makes a link that is safe to paste', () => {
  expect(eventMenuUrl('a b/c')).toMatch(/\/m\/a%20b%2Fc$/);
});
