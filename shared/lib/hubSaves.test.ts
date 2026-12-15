import { beforeEach, describe, expect, it, vi } from 'vitest';

import { homeCounts, resetHomeCounts } from './homeCounts';
import { createHubSaves } from './hubSaves';
import { claimHubCard, fetchHubPeek, fetchSavedHubCards } from './supabase/cookingHub';
import { fetchRecipeCount } from './supabase/recipes';

vi.mock('./supabase/cookingHub', () => ({ claimHubCard: vi.fn(), fetchSavedHubCards: vi.fn(), fetchHubPeek: vi.fn() }));
vi.mock('./supabase/recipes', () => ({ fetchRecipeCount: vi.fn() }));

const claim = vi.mocked(claimHubCard);
const lookUp = vi.mocked(fetchSavedHubCards);

beforeEach(() => {
  vi.resetAllMocks();
  resetHomeCounts();
  homeCounts.tellRecipes('me', 3);
});

describe('saving Hub cards', () => {
  it('shows a save at once, with the number on the switch, then the recipe it made', async () => {
    let done!: (id: string) => void;
    claim.mockReturnValue(new Promise((resolve) => (done = resolve)));
    const saves = createHubSaves('');
    const saving = saves.save('card');
    expect(saves.get()).toEqual({ card: null });
    expect(homeCounts.get().recipes).toBe(4);
    done('recipe');
    await expect(saving).resolves.toBe('recipe');
    expect(saves.get()).toEqual({ card: 'recipe' });
  });

  it('puts a failed save back and says so', async () => {
    claim.mockRejectedValue(new Error('offline'));
    const saves = createHubSaves('');
    await expect(saves.save('card')).rejects.toThrow('offline');
    expect(saves.get()).toEqual({});
    expect(homeCounts.get().recipes).toBe(3);
  });

  it('looks a card up once, and again when asked to', async () => {
    lookUp.mockResolvedValue({ a: 'recipe-a' });
    const saves = createHubSaves('');
    await saves.check(['a', 'b']);
    await saves.check(['a', 'b']);
    expect(lookUp).toHaveBeenCalledTimes(1);
    expect(saves.get()).toEqual({ a: 'recipe-a' });
    // Deleted from the Library meanwhile.
    lookUp.mockResolvedValue({});
    await saves.check(['a', 'b'], true);
    expect(saves.get()).toEqual({});
  });

  it('asks again after a failed look-up', async () => {
    lookUp.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ a: 'recipe-a' });
    const saves = createHubSaves('');
    await saves.check(['a']);
    await saves.check(['a']);
    expect(saves.get()).toEqual({ a: 'recipe-a' });
  });
});

describe('the numbers on the switch', () => {
  it('asks only for what is not known, and forgets them for another account', async () => {
    vi.mocked(fetchHubPeek).mockResolvedValue({ count: 1200, photos: [] });
    vi.mocked(fetchRecipeCount).mockResolvedValue(7);
    await homeCounts.ask('me');
    expect(fetchRecipeCount).not.toHaveBeenCalled();
    expect(homeCounts.get()).toMatchObject({ recipes: 3, hub: { count: 1200 } });
    await homeCounts.ask('someone-else');
    expect(homeCounts.get().recipes).toBe(7);
    expect(fetchHubPeek).toHaveBeenCalledTimes(1);
  });
});
