import { detectPlatform } from '../platformUrls';
import { isHubPlatform, recipeCardCanonicalKey } from '../recipeCardKey';
import { supabase } from './client';
import { fetchProfile, profileQuota } from './profile';
import { fetchRecipeByUrl } from './recipes';

/**
 * Whether the server would open this link for free: the recipe is already in the Library, or (for a Snap) in the Hub.
 * A short or share link that doesn't name its post can't be looked up here, so it counts as a new import.
 */
async function opensForFree(url: string, mode: 'extract' | 'invent'): Promise<boolean> {
  const platform = detectPlatform(url);
  const key = mode === 'extract' && isHubPlatform(platform) ? recipeCardCanonicalKey(platform, url) : null;
  const [saved, card] = await Promise.all([
    fetchRecipeByUrl(url, mode === 'invent' ? 'invented' : 'extracted'),
    key ? supabase.from('recipe_cards').select('id').eq('canonical_key', key).is('hidden_at', null).maybeSingle() : null,
  ]);
  if (card?.error) throw card.error;
  return Boolean(saved || card?.data);
}

/**
 * True when an import needs a credit and there is none, so the app says so at once and never starts it. Asking the
 * server took 2 to 5 seconds behind the "reading your recipe" screen.
 *
 * `knownCredits` is the balance on screen (null while it loads). With credits there, this answers without a request.
 * Otherwise the balance is read again first: credits may have been bought on another device, or a new month begun.
 * Any doubt (offline, a failed read) answers false: the server still checks every import before it costs anything.
 */
export async function importNeedsCredits(opts: {
  userId: string;
  knownCredits: number | null;
  mode: 'extract' | 'invent';
  /** The link, or null for a photo or a PDF. */
  url: string | null;
}): Promise<boolean> {
  const { userId, knownCredits, mode, url } = opts;
  if (knownCredits !== null && knownCredits > 0) return false;
  try {
    const [profile, free] = await Promise.all([fetchProfile(userId), url ? opensForFree(url, mode) : false]);
    const quota = profileQuota(profile);
    return quota !== null && quota.totalCredits <= 0 && !free;
  } catch {
    return false;
  }
}
