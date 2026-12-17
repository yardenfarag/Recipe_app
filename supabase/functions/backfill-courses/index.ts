import { parseUuidCursor, readBackfillBody } from '../_shared/core/backfillRequest.ts';
import { handler, HttpError } from '../_shared/core/handler.ts';
import type { Db } from '../_shared/core/supabaseAdmin.ts';
import {
  clampLabelBatchSize,
  type LabelBackfillDb,
  type PendingRow,
  runLabelBackfillBatch,
} from '../_shared/recipes/enrich/labelBackfill.ts';
import { type CourseKey, deriveRecipeCourses } from '../_shared/recipes/enrich/recipeCourses.ts';
import type { PetKey } from '../_shared/recipes/petTreats.ts';

type Table = 'recipe_cards' | 'recipes';

/** One answer: the courses, and the pets it is a treat for (PIN-243). */
type CoursesLabel = { courses: CourseKey[]; treatFor: PetKey[] | null };

interface RequestBody {
  /** recipe_cards (default): Hub cards. recipes: Library recipes. */
  table?: string;
  /** next_cursor from the previous response; omit to start. */
  after?: string | null;
  /** 1–20, default 20. */
  limit?: number;
  /** Only count the rows still to do; no model calls. */
  dry_run?: boolean;
}

function parseRequest(raw: unknown): { table: Table; after: string | null; dryRun: boolean; limit: unknown } {
  const body = (raw ?? {}) as RequestBody;
  const table = body.table ?? 'recipe_cards';
  if (table !== 'recipe_cards' && table !== 'recipes') {
    throw HttpError.legacy(400, 'table must be recipe_cards or recipes');
  }
  return { table, after: parseUuidCursor(body.after), dryRun: body.dry_run === true, limit: body.limit };
}

function supabaseCoursesDb(admin: Db, table: Table): LabelBackfillDb<CoursesLabel> {
  return {
    async fetchPending(after, limit) {
      let query = admin
        .from(table)
        .select('id, title, ingredients, instructions, servings')
        .is('courses', null)
        .order('id', { ascending: true })
        .limit(limit);
      if (after) query = query.gt('id', after);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return (data ?? []) as PendingRow[];
    },
    async countPending() {
      const { count, error } = await admin.from(table).select('id', { count: 'exact', head: true }).is('courses', null);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async save(id, { courses, treatFor }) {
      // `is null`: a check made since the read wins.
      // A card's treat_for only comes from the check before it is public.
      const label = table === 'recipes' && treatFor ? { courses, treat_for: treatFor } : { courses };
      const { data, error } = await admin.from(table).update(label).eq('id', id).is('courses', null).select('id');
      if (error) throw new Error(error.message);
      return (data ?? []).length > 0;
    },
  };
}

/**
 * Admin only (PIN-224). POST { table?, after?, limit?, dry_run? } fills `courses` on rows not checked yet, one batch
 * per call. Call again with `after: next_cursor` until it is null, then do the same for table "recipes".
 * One small model call per row (about $0.0001). Costs users no credits.
 */
handler(
  {
    name: 'backfill-courses',
    auth: 'admin',
    body: 'none',
    legacyErrorShape: true,
    errors: { authInvalid: HttpError.legacy(401, 'Sign in required') },
  },
  async ({ req, admin, log }) => {
    const { table, after, dryRun, limit } = parseRequest(await readBackfillBody(req));
    const db = supabaseCoursesDb(admin, table);
    const started = Date.now();
    try {
      if (dryRun) return { table, dry_run: true, pending: await db.countPending() };

      const result = await runLabelBackfillBatch<CoursesLabel>(db, async (row) => {
        const { courses, treatFor, usages, error } = await deriveRecipeCourses(row);
        return { label: courses && { courses, treatFor }, usages, error };
      }, { after, limit: clampLabelBatchSize(limit) });

      const counts = {
        scanned: result.scanned,
        updated: result.updated,
        still_null: result.stillNull,
        skipped: result.skipped,
        next_cursor: result.nextCursor,
        errors: result.errors.slice(0, 10),
      };
      await log.usage({
        action: 'courses_backfill',
        status: result.errors.length > 0 ? 'partial' : 'ok',
        usages: result.usages,
        tokensCharged: 0,
        durationMs: Date.now() - started,
        metadata: { table, after, ...counts },
      });
      return { table, ...counts };
    } catch (error) {
      console.error('[backfill-courses] batch failed', error);
      throw HttpError.legacy(500, 'Backfill batch failed');
    }
  },
);
