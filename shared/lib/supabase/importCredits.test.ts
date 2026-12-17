import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ fetchProfile: vi.fn(), fetchRecipeByUrl: vi.fn(), card: vi.fn(), keys: [] as string[] }));

vi.mock('./profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./profile')>()),
  fetchProfile: mocks.fetchProfile,
}));
vi.mock('./recipes', () => ({ fetchRecipeByUrl: mocks.fetchRecipeByUrl }));
vi.mock('./client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (_column: string, key: string) => {
          mocks.keys.push(key);
          return { is: () => ({ maybeSingle: mocks.card }) };
        },
      }),
    }),
  },
}));

import { FREE_MONTHLY_EXTRACT_LIMIT } from '../quotas';
import { importNeedsCredits } from './importCredits';

const url = 'https://www.tiktok.com/@cook/video/7706687822383697183';
const balance = (purchased: number, used = FREE_MONTHLY_EXTRACT_LIMIT) => ({ token_balance: purchased, monthly_extracts_used: used });

describe('importNeedsCredits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.keys.length = 0;
    mocks.fetchProfile.mockResolvedValue(balance(0));
    mocks.fetchRecipeByUrl.mockResolvedValue(null);
    mocks.card.mockResolvedValue({ data: null, error: null });
  });

  it('asks nothing when there are credits on screen', async () => {
    expect(await importNeedsCredits({ userId: 'u', knownCredits: 3, mode: 'extract', url })).toBe(false);
    expect(mocks.fetchProfile).not.toHaveBeenCalled();
    expect(mocks.fetchRecipeByUrl).not.toHaveBeenCalled();
  });

  it('refuses a link, a photo and a guess with no credits, also when the balance had not loaded', async () => {
    expect(await importNeedsCredits({ userId: 'u', knownCredits: 0, mode: 'extract', url })).toBe(true);
    expect(await importNeedsCredits({ userId: 'u', knownCredits: null, mode: 'extract', url: null })).toBe(true);
    expect(await importNeedsCredits({ userId: 'u', knownCredits: 0, mode: 'invent', url })).toBe(true);
  });

  it('goes on when credits were bought since the balance was shown', async () => {
    mocks.fetchProfile.mockResolvedValue(balance(10));
    expect(await importNeedsCredits({ userId: 'u', knownCredits: 0, mode: 'extract', url })).toBe(false);
  });

  it('goes on for a link that is free: in the Library, or in the Hub', async () => {
    mocks.fetchRecipeByUrl.mockResolvedValueOnce({ id: 'r' });
    expect(await importNeedsCredits({ userId: 'u', knownCredits: 0, mode: 'extract', url })).toBe(false);
    mocks.card.mockResolvedValueOnce({ data: { id: 'c' }, error: null });
    expect(await importNeedsCredits({ userId: 'u', knownCredits: 0, mode: 'extract', url })).toBe(false);
    expect(mocks.keys).toContain('tiktok:7706687822383697183');
  });

  it('never looks in the Hub for a guess, which is always a new recipe', async () => {
    await importNeedsCredits({ userId: 'u', knownCredits: 0, mode: 'invent', url });
    expect(mocks.fetchRecipeByUrl).toHaveBeenCalledWith(url, 'invented');
    expect(mocks.keys).toEqual([]);
  });

  it('leaves it to the server when anything could not be read', async () => {
    mocks.fetchProfile.mockRejectedValueOnce(new Error('offline'));
    expect(await importNeedsCredits({ userId: 'u', knownCredits: 0, mode: 'extract', url })).toBe(false);
    mocks.card.mockResolvedValueOnce({ data: null, error: new Error('down') });
    expect(await importNeedsCredits({ userId: 'u', knownCredits: 0, mode: 'extract', url })).toBe(false);
    mocks.fetchProfile.mockResolvedValueOnce(null);
    expect(await importNeedsCredits({ userId: 'u', knownCredits: 0, mode: 'extract', url })).toBe(false);
  });
});
