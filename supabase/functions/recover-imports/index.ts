import { handler } from '../_shared/core/handler.ts';
import { searchWeb } from '../_shared/recipes/askSearch.ts';
import { decideStep } from '../_shared/recovery/agent.ts';
import { readLink } from '../_shared/recovery/readLink.ts';
import { alertAdmins, emailUnseen, recoverDueCases } from '../_shared/recovery/run.ts';

/**
 * POST from the cron job (migration 20261228210000_recovery_agent: every hour, x-email-cron-secret)
 * -> { status: 'ok', prepared, needs_you, waiting, alerts, emails }
 *
 * The recovery agent (PIN-251, ADR 055). It looks at links cooks couldn't import and leaves each with a prepared recipe
 * or a reason, for an admin on the Failed imports page. It emails the team once per case, and repeats an approved
 * message by email to a cook who hasn't seen it in a day. It never sends a recipe or words of its own to a cook.
 */
handler(
  {
    name: 'recover-imports',
    auth: 'secret',
    secret: { header: 'x-email-cron-secret', rpc: 'email_cron_secret_matches' },
    // Called by pg_net only.
    cors: false,
    body: 'none',
  },
  async ({ admin }) => {
    // The emails first: they are quick, and a slow case must not hold up what was approved yesterday.
    const emails = await emailUnseen(admin, Deno.env.get('SUPABASE_URL') ?? '');
    const counts = await recoverDueCases(admin, { read: readLink, search: searchWeb, decide: decideStep });
    const alerts = await alertAdmins(admin);
    return { status: 'ok', ...counts, alerts, emails };
  },
);
