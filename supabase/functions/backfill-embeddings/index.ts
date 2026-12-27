import { parseUuidCursor, readBackfillBody } from '../_shared/core/backfillRequest.ts';
import { handler, HttpError } from '../_shared/core/handler.ts';
import { RECIPE_EMBEDDING_NAME } from '../_shared/llm/embeddings.ts';
import { embedBatch, embedDeps, type EmbeddingSource } from '../_shared/recipes/enrich/embedRecipes.ts';

const MAX_BATCH = 100;

interface RequestBody {
  /** recipe_cards (default): Hub cards. recipes: Library recipes. */
  table?: string;
  /** next_cursor from the previous response; omit to start. */
  after?: string | null;
  /** 1–100, default 100. */
  limit?: number;
  /** Only count the rows still to do; no model calls. */
  dry_run?: boolean;
}

function parseRequest(raw: unknown): { table: EmbeddingSource; after: string | null; dryRun: boolean; limit: number } {
  const body = (raw ?? {}) as RequestBody;
  const table = body.table ?? 'recipe_cards';
  if (table !== 'recipe_cards' && table !== 'recipes') {
    throw new HttpError(400, 'invalid_request', 'table must be recipe_cards or recipes');
  }
  const limit = Number.isInteger(body.limit) ? Math.min(Math.max(body.limit!, 1), MAX_BATCH) : MAX_BATCH;
  return { table, after: parseUuidCursor(body.after), dryRun: body.dry_run === true, limit };
}

/**
 * Admin only (PIN-117). POST { table?, after?, limit?, dry_run? } makes the search vectors of recipes that have none,
 * or one made from an older text, one batch per call. Call again with `after: next_cursor` until it is null, then do
 * the same for table "recipes". Recipes saved since PIN-117 get theirs from embed-recipes. About $0.00004 a recipe.
 */
handler(
  { name: 'backfill-embeddings', auth: 'admin', body: 'none' },
  async ({ req, admin, log }) => {
    const { table, after, dryRun, limit } = parseRequest(await readBackfillBody(req));
    const started = Date.now();
    if (dryRun) {
      const { count, error } = await admin.rpc(
        'recipes_without_embedding',
        { p_source: table, p_model: RECIPE_EMBEDDING_NAME },
        { count: 'exact', head: true },
      );
      if (error) throw new Error(`count failed: ${error.message}`);
      return { status: 'ok', table, dry_run: true, pending: count ?? 0 };
    }
    const { data, error } = await admin.rpc('recipes_without_embedding', {
      p_source: table,
      p_model: RECIPE_EMBEDDING_NAME,
      ...(after ? { p_after: after } : {}),
      p_limit: limit,
    });
    if (error) throw new Error(`read failed: ${error.message}`);
    const { usages, errors, outOfCredit, ...counts } = await embedBatch(data ?? [], embedDeps(admin));
    // Out of credit: start again from the same place once there is some.
    const nextCursor = outOfCredit ? after : data?.length === limit ? data[data.length - 1].id : null;
    const summary = { ...counts, next_cursor: nextCursor, out_of_credit: outOfCredit, errors: errors.slice(0, 10) };
    if (counts.scanned > 0) {
      await log.usage({
        action: 'recipe_embeddings_backfill',
        status: counts.failed > 0 ? 'partial' : 'ok',
        usages,
        tokensCharged: 0,
        durationMs: Date.now() - started,
        metadata: { table, after, ...summary },
      });
    }
    return { status: 'ok', table, ...summary };
  },
);
