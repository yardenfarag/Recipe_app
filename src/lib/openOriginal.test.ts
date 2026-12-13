import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { recipeSource } from '@shared/lib/recipeSource';

import { openOriginal, originalLink } from './openOriginal';

vi.mock('expo-linking', () => ({ openURL: vi.fn(async () => true) }));
vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn(async () => ({ type: 'opened' })) }));

const linkOf = (recipe: Parameters<typeof recipeSource>[0]) => originalLink(recipeSource(recipe), recipe.original_url);

describe('originalLink', () => {
  it('is the page the recipe was saved from', () => {
    const tiktok = 'https://www.tiktok.com/@lazy.chef/video/1';
    expect(linkOf({ platform: 'tiktok', original_url: ` ${tiktok} ` })).toBe(tiktok);
    expect(linkOf({ platform: 'web', original_url: 'https://smittenkitchen.com/pie' })).toBe('https://smittenkitchen.com/pie');
  });

  it('is nothing for a photo, a recipe without a source, or an address that is not a web page', () => {
    expect(linkOf({ platform: 'photo', original_url: 'https://x/photo.jpg' })).toBeNull();
    expect(linkOf({ platform: 'tiktok', original_url: undefined })).toBeNull();
    expect(linkOf({ platform: 'web', original_url: 'javascript:alert(1)' })).toBeNull();
    expect(originalLink(null, 'https://smittenkitchen.com/pie')).toBeNull();
  });
});

describe('openOriginal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('opens a website over Pinch', async () => {
    await openOriginal('https://smittenkitchen.com/pie', 'web');
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://smittenkitchen.com/pie');
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it('hands a post to the phone, so its own app can open it', async () => {
    await openOriginal('https://www.tiktok.com/@lazy.chef/video/1', 'tiktok');
    expect(Linking.openURL).toHaveBeenCalledWith('https://www.tiktok.com/@lazy.chef/video/1');
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });
});
