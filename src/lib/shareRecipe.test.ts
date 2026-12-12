import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ share: vi.fn() }));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Share: { share: mocks.share, dismissedAction: 'dismissedAction' },
}));

import { recipeSourceShareUrl, shareRecipe } from '@/lib/shareRecipe';

describe('recipeSourceShareUrl', () => {
  it('returns a trimmed source URL', () => {
    expect(recipeSourceShareUrl(' https://youtu.be/abc ')).toBe('https://youtu.be/abc');
  });

  it('returns null when there is nothing to share', () => {
    expect(recipeSourceShareUrl(undefined)).toBeNull();
    expect(recipeSourceShareUrl('')).toBeNull();
    expect(recipeSourceShareUrl('   ')).toBeNull();
  });
});

describe('shareRecipe', () => {
  it('opens the share sheet with the link', async () => {
    mocks.share.mockResolvedValue({ action: 'sharedAction' });

    await expect(shareRecipe({ title: 'Pasta', url: 'https://youtu.be/abc' })).resolves.toBe('shared');
    expect(mocks.share).toHaveBeenCalledWith({ title: 'Pasta', message: 'Pasta\nhttps://youtu.be/abc' });
  });

  it('reports a closed share sheet as dismissed', async () => {
    mocks.share.mockResolvedValue({ action: 'dismissedAction' });
    await expect(shareRecipe({ title: 'Pasta', url: 'https://youtu.be/abc' })).resolves.toBe('dismissed');
  });
});
