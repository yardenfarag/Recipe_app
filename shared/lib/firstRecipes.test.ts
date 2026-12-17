import { beforeEach, describe, expect, it, vi } from 'vitest';

import { chooseFirstRecipes, fetchFirstRecipeChoices, fitsAllDiets, saveFirstRecipes } from './firstRecipes';
import { saveAllFromHub } from './hubFit';
import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from './kitchenProfile';
import { supabase } from './supabase/client';
import type { RecipeCard } from '../types/recipeCard';

vi.mock('./hubFit', () => ({ saveAllFromHub: vi.fn() }));
vi.mock('./supabase/client', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));

function card(id: string, overrides: Partial<RecipeCard> = {}): RecipeCard {
  return {
    id,
    canonical_key: id,
    canonical_url: `https://example.com/${id}`,
    original_url: `https://example.com/${id}`,
    platform: 'web',
    title: id,
    image_url: `https://example.com/${id}.jpg`,
    ingredients: [{ name: 'rice', quantity: 1, unit: 'cup' }],
    instructions: [],
    servings: 2,
    extraction_status: 'full',
    tags: [],
    save_count: 0,
    extract_hit_count: 0,
    created_at: '2026-11-01T00:00:00Z',
    diets: [],
    ...overrides,
  };
}

const kitchen = (overrides: Partial<KitchenProfile>): KitchenProfile => ({ ...EMPTY_KITCHEN_PROFILE, ...overrides });

describe('chooseFirstRecipes', () => {
  it('keeps the Hub order when the cook gave no preferences', () => {
    const cards = [card('a'), card('b'), card('c')];
    expect(chooseFirstRecipes(cards, EMPTY_KITCHEN_PROFILE).map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  it('never offers a recipe with an allergen or a dislike in it', () => {
    const cards = [
      card('shrimp', { ingredients: [{ name: 'shrimp', quantity: 200, unit: 'g' }] }),
      card('cilantro', { ingredients: [{ name: 'fresh cilantro', quantity: 1, unit: 'bunch' }] }),
      card('rice'),
    ];
    const chosen = chooseFirstRecipes(cards, kitchen({ allergies: ['shellfish'], dislikes: ['cilantro'] }));
    expect(chosen.map((c) => c.id)).toEqual(['rice']);
  });

  it('puts recipes that fit every diet first, then some, then none', () => {
    const cards = [
      card('none', { diets: [] }),
      card('some', { diets: ['keto'] }),
      card('all', { diets: ['keto', 'gluten_free'] }),
    ];
    const chosen = chooseFirstRecipes(cards, kitchen({ diets: ['keto', 'gluten_free'] }));
    expect(chosen.map((c) => c.id)).toEqual(['all', 'some', 'none']);
  });

  it('puts recipes without a picture after the ones with one, and stops at the count', () => {
    const cards = [card('bare', { image_url: null }), card('a'), card('b')];
    expect(chooseFirstRecipes(cards, EMPTY_KITCHEN_PROFILE, 2).map((c) => c.id)).toEqual(['a', 'b']);
  });
});

describe('fitsAllDiets', () => {
  it('is true only with diets, all of them fitted', () => {
    expect(fitsAllDiets(card('a', { diets: ['vegan'] }), EMPTY_KITCHEN_PROFILE)).toBe(false);
    expect(fitsAllDiets(card('a', { diets: ['vegan'] }), kitchen({ diets: ['vegan'] }))).toBe(true);
    expect(fitsAllDiets(card('a', { diets: ['vegan'] }), kitchen({ diets: ['vegan', 'keto'] }))).toBe(false);
  });
});

describe('fetchFirstRecipeChoices', () => {
  it('gives titles in the app language, also for a Hebrew card labelled English', async () => {
    const cards = [
      card('a', { title: 'Beef Stew', source_language: 'en' }),
      card('b', { title: 'קבב בתנור', source_language: 'en' }),
      card('c', { title: 'Fiambre casero de pollo', source_language: 'es' }),
    ];
    const titles = [
      { card_id: 'b', title: 'Oven-Baked Kebab' },
      { card_id: 'c', title: 'Homemade Chicken Cold Cuts' },
    ];
    const ids = vi.fn().mockResolvedValue({ data: titles, error: null });
    const language = vi.fn(() => ({ in: ids }));
    vi.mocked(supabase.rpc).mockResolvedValue({ data: cards, error: null } as never);
    vi.mocked(supabase.from).mockReturnValue({ select: () => ({ eq: language }) } as never);

    const chosen = await fetchFirstRecipeChoices(EMPTY_KITCHEN_PROFILE, 'en');

    expect(language).toHaveBeenCalledWith('language_code', 'en');
    expect(ids).toHaveBeenCalledWith('card_id', ['b', 'c']);
    expect(chosen.map((c) => c.display_title ?? c.title)).toEqual([
      'Beef Stew',
      'Oven-Baked Kebab',
      'Homemade Chicken Cold Cuts',
    ]);
  });
});

describe('saveFirstRecipes', () => {
  const save = vi.mocked(saveAllFromHub);
  const ok = (value: string) => ({ status: 'fulfilled' as const, value });
  beforeEach(() => save.mockReset());

  it('gives the first pick that is being made theirs, to open it', async () => {
    save.mockResolvedValue({ results: [ok('a'), ok('b'), { status: 'rejected', reason: new Error() }], fitting: Promise.resolve(['b']) });
    await expect(saveFirstRecipes('me', ['1', '2', '3'])).resolves.toEqual({ saved: 2, failed: 1, fitting: 'b' });
  });

  it('gives none when they all fit, or when it takes too long to say', async () => {
    save.mockResolvedValue({ results: [ok('a')], fitting: Promise.resolve([]) });
    await expect(saveFirstRecipes('me', ['1'])).resolves.toMatchObject({ saved: 1, fitting: null });
    vi.useFakeTimers();
    save.mockResolvedValue({ results: [ok('a')], fitting: new Promise(() => undefined) });
    const waiting = saveFirstRecipes('me', ['1']);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(waiting).resolves.toMatchObject({ saved: 1, fitting: null });
    vi.useRealTimers();
  });
});
