import { handler } from '../_shared/core/handler.ts';
import { type Db, toJson } from '../_shared/core/supabaseAdmin.ts';
import { type PartsSweepDb, type PartsSweepRow, runPartsSweep } from '../_shared/recipes/enrich/partsSweep.ts';
import { workOutParts } from '../_shared/recipes/enrich/workOutParts.ts';

/**
 * POST from the cron job (migration 20261214200000_fill_ingredient_parts: every 10 minutes while the queue has rows,
 * x-email-cron-secret) -> { status: 'ok', ...counts }
 *
 * Works out the part headings of recipes and Hub cards saved before headings existed (partsSweep.ts), Hub cards
 * first. About 0.002 dollars a row. When the queue is empty for good, the job, the queue and this function can go.
 */

const ROWS_PER_RUN = 40;
const CONCURRENCY = 5;
const CALL_TIMEOUT_MS = 25_000;
/** No row starts after this; the slowest one then still ends well inside the 150 s limit. */
const RUN_BUDGET_MS = 100_000;

function sweepDb(admin: Db): PartsSweepDb {
  const check = (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  };
  return {
    async fetchQueued(limit) {
      const { data, error } = await admin.rpc('ingredient_parts_queue_rows', { p_limit: limit });
      check(error);
      return (data ?? []) as unknown as PartsSweepRow[];
    },
    async save(row, worked) {
      const { data, error } = await admin.rpc('apply_ingredient_parts', {
        p_source: row.source,
        p_id: row.id,
        p_before: toJson(row.ingredients),
        p_order: worked.order,
        p_parts: worked.parts,
        p_translations: toJson(worked.translations),
      });
      check(error);
      return data === true;
    },
    async removeFromQueue(row) {
      const { error } = await admin.from('ingredient_parts_queue').delete().eq('source', row.source).eq('row_id', row.id);
      check(error);
    },
    async countFailure(row) {
      const { error } = await admin.rpc('ingredient_parts_failed', { p_source: row.source, p_id: row.id });
      check(error);
    },
  };
}

handler(
  {
    name: 'fill-ingredient-parts',
    auth: 'secret',
    secret: { header: 'x-email-cron-secret', rpc: 'email_cron_secret_matches' },
    // Called by pg_net only.
    cors: false,
    body: 'none',
  },
  async ({ admin, log }) => {
    const started = Date.now();
    const { usages, errors, ...counts } = await runPartsSweep(
      sweepDb(admin),
      (row) => workOutParts(row, { translate: true, timeoutMs: CALL_TIMEOUT_MS }),
      { limit: ROWS_PER_RUN, concurrency: CONCURRENCY, stopAt: started + RUN_BUDGET_MS },
    );
    if (counts.scanned > 0) {
      await log.usage({
        action: 'ingredient_parts_sweep',
        status: errors.length > 0 ? 'partial' : 'ok',
        usages,
        tokensCharged: 0,
        durationMs: Date.now() - started,
        metadata: { ...counts, errors: errors.slice(0, 10) },
      });
    }
    return { status: 'ok', ...counts, errors: errors.slice(0, 5) };
  },
);
