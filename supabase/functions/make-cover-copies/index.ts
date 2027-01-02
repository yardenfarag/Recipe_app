import { handler } from '../_shared/core/handler.ts';
import { copyStore, runCoverCopies } from '../_shared/extraction/coverCopies.ts';

/**
 * POST from the cron job (migration 20270102120000_cover_copies: every minute while a photo is waiting,
 * x-email-cron-secret) -> { status: 'ok', counts, left }
 *
 * Makes the small copies of new recipe photos (PIN-258, ADR 058), one large photo a call or several small ones. No model and no paid
 * service. A photo that fails stays queued and is tried again later, four times at most (claim_cover_copy).
 */
handler(
  {
    name: 'make-cover-copies',
    auth: 'secret',
    secret: { header: 'x-email-cron-secret', rpc: 'email_cron_secret_matches' },
    // Called by pg_net only.
    cors: false,
    body: 'none',
  },
  async ({ admin }) => {
    const run = await runCoverCopies(
      copyStore(admin),
      async () => {
        const { data, error } = await admin.rpc('claim_cover_copy');
        if (error) throw new Error(`claim failed: ${error.message}`);
        return data || null;
      },
      async (path) => {
        const { error } = await admin.from('cover_copy_queue').delete().eq('path', path);
        if (error) throw new Error(`queue delete failed: ${error.message}`);
      },
    );
    console.log('[make-cover-copies]', { counts: run.counts, workMs: run.workMs, left: run.left.slice(0, 5) });
    return { status: 'ok', counts: run.counts, left: run.left.length };
  },
);
