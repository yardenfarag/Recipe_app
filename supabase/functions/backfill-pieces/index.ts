import { parseUuidCursor, readBackfillBody } from '../_shared/core/backfillRequest.ts';
import { handler, HttpError } from '../_shared/core/handler.ts';
import { type Db, toJson } from '../_shared/core/supabaseAdmin.ts';
import { findPieces } from '../_shared/recipes/enrich/findPieces.ts';
import {
  clampLabelBatchSize,
  type DeriveLabelFn,
  type LabelBackfillDb,
  type PendingRow,
  runLabelBackfillBatch,
} from '../_shared/recipes/enrich/labelBackfill.ts';
import type { StoredPieces } from '../_shared/recipes/pieces.ts';

interface RequestBody {
  /** Hub cards (default) or Library recipes. */
  table?: 'recipe_cards' | 'recipes';
  /** next_cursor from the previous response; omit to start. */
  after?: string | null;
  /** 1–20, default 20. */
  limit?: number;
  /** Only count the rows still to do; no model calls. */
  dry_run?: boolean;
}

const derive: DeriveLabelFn<StoredPieces> = async (row) => {
  try {
    const { pieces, usage } = await findPieces({ title: String(row.title ?? ''), instructions: row.instructions });
    return { label: pieces, usages: usage ? [usage] : [] };
  } catch (error) {
    return { label: null, usages: [], error: error instanceof Error ? error.message : String(error) };
  }
};

function piecesDb(admin: Db, table: 'recipe_cards' | 'recipes', onRows: (rows: PendingRow[]) => void): LabelBackfillDb<StoredPieces> {
  // The columns used are on both tables; typed as recipes so one set of filters serves both.
  const from = () => admin.from(table as 'recipes');
  return {
    async fetchPending(after, limit) {
      let query = from().select('id, title, ingredients, instructions').is('pieces', null).eq('extraction_status', 'full')
        .order('id', { ascending: true }).limit(limit);
      if (after) query = query.gt('id', after);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as PendingRow[];
      onRows(rows);
      return rows;
    },
    async countPending() {
      const { count, error } = await from().select('id', { count: 'exact', head: true }).is('pieces', null).eq('extraction_status', 'full');
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async save(id, pieces) {
      const { data, error } = await from().update({ pieces: toJson(pieces) }).eq('id', id).is('pieces', null).select('id');
      if (error) throw new Error(error.message);
      return (data ?? []).length > 0;
    },
  };
}

/**
 * Admin only. POST { table?, after?, limit?, dry_run? } reads how many pieces a recipe makes ("20-25 nuggets") from the
 * title and steps of rows saved before imports kept it, one batch per call. Call again with `after: next_cursor` until
 * it is null. `found` lists what it read, for a person to check. One cheap model call per row, all of a batch at once.
 */
handler(
  {
    name: 'backfill-pieces',
    auth: 'admin',
    body: 'none',
    legacyErrorShape: true,
    errors: { authInvalid: HttpError.legacy(401, 'Sign in required') },
  },
  async ({ req, admin, log }) => {
    const body = ((await readBackfillBody(req)) ?? {}) as RequestBody;
    const after = parseUuidCursor(body.after);
    const table = body.table === 'recipes' ? 'recipes' : 'recipe_cards';
    const answers = new Map<string, ReturnType<typeof derive>>();
    const db = piecesDb(admin, table, (rows) => rows.forEach((row) => answers.set(row.id, derive(row))));
    const started = Date.now();
    try {
      if (body.dry_run === true) return { dry_run: true, table, pending: await db.countPending() };

      const found: { id: string; title: string; pieces: StoredPieces }[] = [];
      const result = await runLabelBackfillBatch<StoredPieces>(db, async (row) => {
        const answer = await (answers.get(row.id) ?? derive(row));
        if (answer.label && 'min' in answer.label) found.push({ id: row.id, title: String(row.title ?? ''), pieces: answer.label });
        return answer;
      }, { after, limit: clampLabelBatchSize(body.limit) });

      const counts = {
        table,
        scanned: result.scanned,
        updated: result.updated,
        still_null: result.stillNull,
        next_cursor: result.nextCursor,
        errors: result.errors.slice(0, 10),
      };
      await log.usage({
        action: 'pieces_backfill',
        status: result.errors.length > 0 ? 'partial' : 'ok',
        usages: result.usages,
        tokensCharged: 0,
        durationMs: Date.now() - started,
        metadata: { after, found: found.length, ...counts },
      });
      return { ...counts, found };
    } catch (error) {
      console.error('[backfill-pieces] batch failed', error);
      throw HttpError.legacy(500, 'Backfill batch failed');
    }
  },
);
