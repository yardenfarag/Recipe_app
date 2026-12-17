import { type Db } from '../core/supabaseAdmin.ts';
import { logUsageEvent } from '../core/usageLog.ts';

/** Path words that say what kind of link it is. Anything else (a username, a code) is hidden. */
const LINK_WORDS = new Set([
  'channel', 'clip', 'explore', 'live', 'p', 'pin', 'playlist', 'post', 'reel', 'reels', 'results', 'share', 'shorts',
  'stories', 'tv', 'v', 'video', 'watch',
]);

/**
 * What a link looks like, without saying whose it is: `instagram.com/share/…`. Enough to notice a link format
 * Pinch doesn't know yet. The query is dropped, since share links carry the sharer's id there.
 */
export function linkShape(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean).map((part) => LINK_WORDS.has(part.toLowerCase()) ? part : '…');
    return [u.hostname.toLowerCase().replace(/^www\./, ''), ...parts.slice(0, 4)].join('/');
  } catch {
    return 'unreadable';
  }
}

/**
 * Records a link that was turned away because it names no post, video or pin (or is an AI chat), so it shows among the
 * admin dashboard's failures. Signed-in users only: guests can't import, and anyone can call the function.
 */
export async function logRejectedLink(
  admin: Db | null,
  input: {
    action: 'extract' | 'invent';
    userId?: string | null;
    platform: string;
    url: string;
    startedAt: number;
    reason?: 'invalid_link' | 'ai_chat_link';
  },
): Promise<void> {
  if (!input.userId) return;
  try {
    await logUsageEvent(admin, {
      userId: input.userId,
      action: input.action,
      platform: input.platform,
      status: 'failed',
      tokensCharged: 0,
      durationMs: Date.now() - input.startedAt,
      errorMessage: `${input.reason ?? 'invalid_link'}: ${linkShape(input.url)}`,
    });
  } catch (err) {
    console.warn('[rejectedLink] not logged', { error: err instanceof Error ? err.message : String(err) });
  }
}
