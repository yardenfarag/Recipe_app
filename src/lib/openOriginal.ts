import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import type { RecipeSource } from '@shared/lib/recipeSource';

/** The page a recipe was saved from, when there is one to open: never for a photo, and only a web address. */
export function originalLink(source: RecipeSource | null, originalUrl?: string | null): string | null {
  if (!source || source.platform === 'photo') return null;
  const url = originalUrl?.trim() ?? '';
  return /^https?:\/\//i.test(url) ? url : null;
}

/**
 * A website opens over Pinch, so closing it lands back on the recipe. A post goes to the phone, which opens it in
 * TikTok, Instagram and so on when installed: inside an in-app browser those sites mostly ask people to sign in.
 */
export async function openOriginal(url: string, platform: RecipeSource['platform']): Promise<void> {
  if (platform === 'web') await WebBrowser.openBrowserAsync(url);
  else await Linking.openURL(url);
}
