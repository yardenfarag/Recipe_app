import { Platform, Share } from 'react-native';

export type ShareRecipeResult = 'shared' | 'dismissed';

/** Source video/page URL if the recipe has one to send to friends. */
export function recipeSourceShareUrl(originalUrl?: string | null): string | null {
  const url = originalUrl?.trim();
  return url || null;
}

/** The system share sheet (WhatsApp, Messages, Copy, …). */
export async function shareRecipe(options: {
  title: string;
  url: string;
}): Promise<ShareRecipeResult> {
  const title = options.title.trim() || 'Recipe';
  const url = options.url.trim();
  if (!url) throw new Error('No link to share');

  // Android ignores `url`; fold it into `message`. iOS uses `url` for link targets.
  const result =
    Platform.OS === 'ios'
      ? await Share.share({ title, message: title, url })
      : await Share.share({
          title,
          message: `${title}\n${url}`,
        });

  if (result.action === Share.dismissedAction) return 'dismissed';
  return 'shared';
}
