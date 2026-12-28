import { withDailyAiUsage } from '../_shared/core/dailyAiUsage.ts';
import { handler, HttpError } from '../_shared/core/handler.ts';
import { LIBRARY_SEARCH_DAILY_LIMIT } from '../_shared/llm/pricing.ts';
import { librarySearchDeps, parseLibrarySearchRequest, searchLibrary } from '../_shared/recipes/librarySearch.ts';

const searchFailed = new HttpError(503, 'search_failed', "Couldn't search by meaning.");

/**
 * POST { query } → { status: 'ok', hits: [{ id, score }] }, best first (PIN-118, ADR 053)
 *
 * The cook's own recipes nearest in meaning to what they typed. Free, with a daily cap no cook meets by searching. The
 * app shows its own word search meanwhile, and keeps to that when this fails or the cap is reached.
 *
 * Only failures get a usage row: a search costs about a millionth of a dollar and there are many, so they would bury
 * the admin Logs. How many there were is in ai_usage_daily.
 */
handler(
  { name: 'search-library', auth: 'user', maxBodyBytes: 4_000, input: parseLibrarySearchRequest },
  async ({ input, user, authed, admin, log }) =>
    await withDailyAiUsage(admin, user.id, 'library_search', LIBRARY_SEARCH_DAILY_LIMIT, async () => {
      try {
        return { status: 'ok', hits: await searchLibrary(input.query, librarySearchDeps(authed)) };
      } catch (err) {
        // Never what was searched for.
        const errorMessage = err instanceof Error ? err.message.slice(0, 300) : 'error';
        console.error('[search-library]', errorMessage);
        await log.usage({ action: 'library_search', status: 'error', tokensCharged: 0, errorMessage });
        throw searchFailed;
      }
    }),
);
