/**
 * Links a cook couldn't import (PIN-251, ADR 054). Kept with the reason, one case per cook and link, so an admin can
 * get them the recipe. Only failures to read a link: not "no recipe found", not a photo, a PDF or a typed text.
 *
 * Nothing here may change how an import ends, so every write swallows its own errors.
 */
import type { Db } from '../core/supabaseAdmin.ts';
import {
  canonicalInstagramUrl,
  canonicalPinterestUrl,
  canonicalTikTokUrl,
  canonicalYouTubeWatchUrl,
  canonicalizeUrlForCompare,
  type Platform,
} from './platform.ts';

/** The link itself was wrong, so there is no recipe to get. */
const NOT_A_CASE = new Set(['invalid_url', 'not_a_webpage']);

const MAX_URL_CHARS = 2048;

export interface FailedLink {
  userId: string | null;
  platform: Platform | 'text';
  /** Empty for a photo, a PDF or a typed text. */
  url: string;
  contentId: string | null;
}

/** The same post shared twice has the same key, whatever its link carries after the "?". Null when there is no link. */
export function failedImportKey({ platform, url, contentId }: Omit<FailedLink, 'userId'>): string | null {
  if (platform === 'photo' || platform === 'text' || platform === 'unknown') return null;
  if (!url.trim() || url.trim().length > MAX_URL_CHARS) return null;
  return contentId ? `${platform}:${contentId}` : canonicalizeUrlForCompare(url);
}

/** The link to keep: the post's plain address when its id is known, without the id of whoever shared it. */
export function failedImportUrl({ platform, url, contentId }: Omit<FailedLink, 'userId'>): string {
  if (contentId) {
    if (platform === 'youtube') return canonicalYouTubeWatchUrl(contentId);
    if (platform === 'instagram') return canonicalInstagramUrl(contentId);
    if (platform === 'tiktok') return canonicalTikTokUrl(contentId);
    if (platform === 'pinterest') return canonicalPinterestUrl(contentId);
  }
  return url.trim();
}

export async function recordFailedImport(
  admin: Db | null,
  link: FailedLink,
  failure: { code: string; error: string; language: string | null },
): Promise<void> {
  const key = failedImportKey(link);
  if (!admin || !link.userId || !key || NOT_A_CASE.has(failure.code)) return;
  try {
    const { error } = await admin.rpc('record_failed_import', {
      p_user_id: link.userId,
      p_link_key: key,
      p_url: failedImportUrl(link),
      p_platform: link.platform,
      p_failure_code: failure.code,
      p_error_message: failure.error.slice(0, 500),
      ...(failure.language ? { p_language: failure.language } : {}),
    });
    if (error) console.error('[failedImports] not recorded', error);
  } catch (err) {
    console.error('[failedImports] not recorded', err);
  }
}

/** A later try gave the cook the recipe, so their open case for the link needs nobody. */
export async function closeWorkedImport(admin: Db | null, link: FailedLink): Promise<void> {
  const key = failedImportKey(link);
  if (!admin || !link.userId || !key) return;
  try {
    const { error } = await admin
      .from('failed_imports')
      .update({ status: 'worked', closed_at: new Date().toISOString() })
      .eq('user_id', link.userId)
      .eq('link_key', key)
      .eq('status', 'open');
    if (error) console.error('[failedImports] not closed', error);
  } catch (err) {
    console.error('[failedImports] not closed', err);
  }
}
