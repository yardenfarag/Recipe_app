import { parseUuidCursor, readBackfillBody } from '../_shared/core/backfillRequest.ts';
import { handler, HttpError } from '../_shared/core/handler.ts';
import { type Db, toJson } from '../_shared/core/supabaseAdmin.ts';
import {
  clampLabelBatchSize,
  type LabelBackfillDb,
  type PendingRow,
  runLabelBackfillBatch,
} from '../_shared/recipes/enrich/labelBackfill.ts';
import { findRecipeNotes, type RecipeNote } from '../_shared/recipes/enrich/recipeNotes.ts';

interface RequestBody {
  /** next_cursor from the previous response; omit to start. */
  after?: string | null;
  /** 1–20, default 20. */
  limit?: number;
  /** Only count the cards still to do; no model calls. */
  dry_run?: boolean;
}

/** What was checked: the notes, and the words they are about. */
type Checked = { notes: RecipeNote[]; ingredients: unknown; instructions: unknown };

function supabaseChecksDb(admin: Db): LabelBackfillDb<Checked> {
  return {
    async fetchPending(after, limit) {
      let query = admin
        .from('recipe_cards')
        .select('id, title, ingredients, instructions, servings')
        .is('check_notes', null)
        .is('hidden_at', null)
        .order('id', { ascending: true })
        .limit(limit);
      if (after) query = query.gt('id', after);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return (data ?? []) as PendingRow[];
    },
    async countPending() {
      const { count, error } = await admin
        .from('recipe_cards')
        .select('id', { count: 'exact', head: true })
        .is('check_notes', null)
        .is('hidden_at', null);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async save(id, { notes, ingredients, instructions }) {
      // Leaves a card alone whose words changed since the read, or that another check answered (it doesn't say which).
      const { error } = await admin.rpc('remember_recipe_check', {
        p_ingredients: toJson(ingredients),
        p_instructions: toJson(instructions),
        p_notes: toJson(notes),
        p_card_id: id,
      });
      if (error) throw new Error(error.message);
      return true;
    },
  };
}

/**
 * Admin only (PIN-231). POST { after?, limit?, dry_run? } checks visible Hub cards that were never checked, and puts the
 * notes on what looks wrong on them, one batch per call. Call again with `after: next_cursor` until it is null.
 * `noted` lists the cards that got notes, for a person to read. One model call per card (about $0.001). Recipes people
 * have saved already are not touched; one saved from a card later takes its notes.
 */
handler(
  {
    name: 'backfill-checks',
    auth: 'admin',
    body: 'none',
    legacyErrorShape: true,
    errors: { authInvalid: HttpError.legacy(401, 'Sign in required') },
  },
  async ({ req, admin, log }) => {
    const body = ((await readBackfillBody(req)) ?? {}) as RequestBody;
    const after = parseUuidCursor(body.after);
    const db = supabaseChecksDb(admin);
    const started = Date.now();
    try {
      if (body.dry_run === true) return { dry_run: true, pending: await db.countPending() };

      const noted: { id: string; title: string; notes: string[] }[] = [];
      const result = await runLabelBackfillBatch<Checked>(db, async (row) => {
        const { id, ingredients, instructions, servings } = row;
        const title = String(row.title ?? '');
        const { notes, usages, error } = await findRecipeNotes({ title, ingredients, instructions, servings });
        if (notes?.length) noted.push({ id, title, notes: notes.map(({ message }) => message) });
        return { label: notes && { notes, ingredients, instructions }, usages, error };
      }, { after, limit: clampLabelBatchSize(body.limit) });

      const counts = {
        scanned: result.scanned,
        updated: result.updated,
        still_null: result.stillNull,
        noted,
        next_cursor: result.nextCursor,
        errors: result.errors.slice(0, 10),
      };
      await log.usage({
        action: 'recipe_check_backfill',
        status: result.errors.length > 0 ? 'partial' : 'ok',
        usages: result.usages,
        tokensCharged: 0,
        durationMs: Date.now() - started,
        metadata: { after, ...counts },
      });
      return counts;
    } catch (error) {
      console.error('[backfill-checks] batch failed', error);
      throw HttpError.legacy(500, 'Backfill batch failed');
    }
  },
);
