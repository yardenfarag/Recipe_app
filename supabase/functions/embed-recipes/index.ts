import { handler } from '../_shared/core/handler.ts';
import { EMBED_BATCH, embedBatch, embedDeps, type EmbedResult } from '../_shared/recipes/enrich/embedRecipes.ts';

/** No batch starts after this; the slowest one then still ends well inside the 150 s limit. */
const RUN_BUDGET_MS = 60_000;

/**
 * POST from the cron job (migration 20261228010000_recipe_embeddings: every minute while something is waiting,
 * x-email-cron-secret) -> { status: 'ok', scanned, stored, skipped, failed }
 *
 * Makes the search vectors of recipes and Hub cards that were saved or changed (PIN-117, ADR 052). About 0.00004
 * dollars a recipe. A row that fails stays queued and is tried again later (claim_embedding_queue).
 */
handler(
  {
    name: 'embed-recipes',
    auth: 'secret',
    secret: { header: 'x-email-cron-secret', rpc: 'email_cron_secret_matches' },
    // Called by pg_net only.
    cors: false,
    body: 'none',
  },
  async ({ admin, log }) => {
    const started = Date.now();
    const total: EmbedResult = {
      scanned: 0,
      stored: 0,
      skipped: 0,
      failed: 0,
      outOfCredit: false,
      usages: [],
      errors: [],
    };
    while (Date.now() - started < RUN_BUDGET_MS) {
      const { data, error } = await admin.rpc('claim_embedding_queue', { p_limit: EMBED_BATCH });
      if (error) throw new Error(`claim failed: ${error.message}`);
      if (!data || data.length === 0) break;
      const batch = await embedBatch(data, embedDeps(admin));
      total.scanned += batch.scanned;
      total.stored += batch.stored;
      total.skipped += batch.skipped;
      total.failed += batch.failed;
      total.usages.push(...batch.usages);
      total.errors.push(...batch.errors);
      // The provider is down or out of credit: the rest waits for a later run.
      if (batch.failed > 0) break;
    }
    const { usages, errors, scanned, stored, skipped, failed } = total;
    const counts = { scanned, stored, skipped, failed };
    if (scanned > 0) {
      await log.usage({
        action: 'recipe_embeddings',
        status: failed > 0 ? 'partial' : 'ok',
        usages,
        tokensCharged: 0,
        durationMs: Date.now() - started,
        metadata: { ...counts, errors: errors.slice(0, 5) },
      });
    }
    return { status: 'ok', ...counts };
  },
);
