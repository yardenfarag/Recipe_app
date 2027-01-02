import { readBackfillBody } from '../_shared/core/backfillRequest.ts';
import { handler, HttpError } from '../_shared/core/handler.ts';
import { copyStore, runCoverCopies } from '../_shared/extraction/coverCopies.ts';

interface RequestBody {
  /** next_cursor from the previous response; omit to start. */
  after?: string | null;
  /** Only count the photos still to do. */
  dry_run?: boolean;
}

/** More than one call gets through, whatever their size. */
const PAGE = 20;

function parseRequest(raw: unknown): { after: string | null; dryRun: boolean } {
  const body = (raw ?? {}) as RequestBody;
  const after = body.after ?? null;
  if (after !== null && typeof after !== 'string') {
    throw new HttpError(400, 'invalid_request', 'after must be a next_cursor value');
  }
  return { after, dryRun: body.dry_run === true };
}

/**
 * Admin only (PIN-258). POST { after?, dry_run? } makes the small copies of recipe photos from before the queue, one
 * large photo a call or several small ones. Call again with `after: next_cursor` until it is null. `left` lists the photos that keep only
 * their full size, and why. Free: no model and no paid service. Steps: supabase/README.md, "Small copies of photos".
 */
handler(
  { name: 'backfill-cover-copies', auth: 'admin', body: 'none' },
  async ({ req, admin }) => {
    const { after, dryRun } = parseRequest(await readBackfillBody(req));
    if (dryRun) {
      const { count, error } = await admin.rpc('covers_without_copies', {}, { count: 'exact', head: true });
      if (error) throw new Error(`count failed: ${error.message}`);
      return { status: 'ok', dry_run: true, pending: count ?? 0 };
    }
    const { data, error } = await admin.rpc('covers_without_copies', { ...(after ? { p_after: after } : {}), p_limit: PAGE });
    if (error) throw new Error(`read failed: ${error.message}`);
    const waiting = (data ?? []).map((row) => row.path);
    const run = await runCoverCopies(copyStore(admin), () => Promise.resolve(waiting.shift() ?? null));
    return {
      status: 'ok',
      counts: run.counts,
      work_ms: run.workMs,
      left: run.left,
      next_cursor: run.finished && (data ?? []).length < PAGE ? null : run.last,
    };
  },
);
