/** One hourly run of recover-imports (ADR 055): the due cases, then the emails about them. */
import type { Json } from '../core/database.types.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { logUsageEvent } from '../core/usageLog.ts';
import { pickLocale } from '../email/copy.ts';
import { recoveryAlertRecipient, renderRecoveryAlert } from '../email/recoveryAlert.ts';
import { OPEN_APP_URL, renderRecoveredEmail } from '../email/render.ts';
import { sendOnce, teamCopy } from '../email/send.ts';
import { unsubscribeLinks } from '../email/unsubscribe.ts';
import { estimateLlmCostUsd, estimateScrapeCreatorsCostUsd } from '../llm/pricing.ts';
import { type AgentDeps, recover } from './agent.ts';
import { bugFingerprint, type BugReport } from './bugReport.ts';
import type { Spend } from './readLink.ts';

/** Raise these with care: a case can read several pages and videos. */
export const DAILY_CASES = 20;
export const DAILY_USD = 1;
/** No case starts after this; with CASE_BUDGET_MS the run ends inside the 150 s limit. */
const START_BUDGET_MS = 30_000;
const CASE_BUDGET_MS = 100_000;
const LOOK_AGAIN_MS = 50 * 60_000;

export function costOf(spend: Spend): number {
  return spend.usages.reduce((sum, usage) => sum + estimateLlmCostUsd(usage), 0) +
    estimateScrapeCreatorsCostUsd(spend.scrapeCredits) + spend.pageReaderCostUsd;
}

export async function recoverDueCases(admin: Db, deps: AgentDeps): Promise<Record<string, number>> {
  const started = Date.now();
  const counts = { prepared: 0, needs_you: 0, waiting: 0 };
  while (Date.now() - started < START_BUDGET_MS) {
    const { data, error } = await admin.rpc('claim_failed_import', { p_daily_cases: DAILY_CASES, p_daily_usd: DAILY_USD });
    if (error) throw new Error(`claim failed: ${error.message}`);
    const item = data?.[0];
    if (!item) break;

    const caseStarted = Date.now();
    const spend: Spend = { usages: [], scrapeCredits: 0, pageReaderCostUsd: 0 };
    const outcome = await recover(item, deps, spend, caseStarted + CASE_BUDGET_MS);
    counts[outcome.state]++;
    const { error: saveError } = await admin
      .from('failed_imports')
      .update({
        agent_state: outcome.state,
        agent_finding: outcome.state === 'needs_you' ? outcome.finding : null,
        agent_next_at: new Date(Date.now() + LOOK_AGAIN_MS).toISOString(),
        agent_cost_usd: Number(item.cost_usd) + costOf(spend),
        ...(outcome.state === 'prepared'
          ? { proposal: outcome.recipe as unknown as Json, proposal_from: outcome.from, proposal_reason: outcome.reason }
          : {}),
      })
      .eq('id', item.id)
      .eq('agent_state', 'working');
    if (saveError) throw new Error(`save failed: ${saveError.message}`);
    if (outcome.state === 'needs_you' && outcome.bug) await fileBug(admin, item.id, outcome.bug);
    // No link and no cook: the case has both, and goes after 30 days.
    await logUsageEvent(admin, {
      action: 'import_recovery',
      platform: item.platform,
      status: outcome.state,
      usages: spend.usages,
      scrapecreatorsCredits: spend.scrapeCredits,
      pageReaderCostUsd: spend.pageReaderCostUsd,
      tokensCharged: 0,
      durationMs: Date.now() - caseStarted,
      metadata: {
        failure_code: item.failure_code,
        look: item.runs,
        ...(outcome.state === 'needs_you' ? { finding: outcome.finding } : {}),
        ...(outcome.state === 'prepared' ? { from_another_page: outcome.from !== null } : {}),
      },
    });
  }
  return counts;
}

/** For the agent that fixes bugs (ADR 056). The case itself is saved by now, and doesn't depend on it. */
async function fileBug(admin: Db, caseId: string, bug: BugReport): Promise<void> {
  const { error } = await admin.rpc('record_import_bug', {
    p_case_id: caseId,
    p_fingerprint: bugFingerprint(bug),
    p_report: bug as unknown as Json,
  });
  if (error) console.error('[recovery] bug not filed', caseId, error);
}

/** One email to the team per case, once the agent is done with it. */
export async function alertAdmins(admin: Db, send: typeof sendOnce = sendOnce): Promise<number> {
  const { data, error } = await admin.rpc('failed_imports_to_alert', { p_limit: 10 });
  if (error) throw new Error(`alerts failed: ${error.message}`);
  const to = recoveryAlertRecipient(Deno.env.get('FAILED_IMPORT_ALERT_EMAIL'));
  let sent = 0;
  for (const row of data ?? []) {
    try {
      if (to) {
        await send(admin, {
          kind: 'support',
          dedupeKey: `failed-import/${row.id}`,
          userId: null,
          to,
          email: renderRecoveryAlert(row),
        });
        sent++;
      }
      const { error: markError } = await admin
        .from('failed_imports')
        .update({ alerted_at: new Date().toISOString() })
        .eq('id', row.id);
      if (markError) throw markError;
    } catch (err) {
      console.error('[recovery] alert not sent', row.id, err);
    }
  }
  return sent;
}

type Words = { title?: string; body?: string; primaryLabel?: string };

/** The approved words by email, to cooks who haven't seen them in the app after a day. */
export async function emailUnseen(admin: Db, functionsBase: string, send: typeof sendOnce = sendOnce): Promise<number> {
  const { data, error } = await admin.rpc('failed_import_followups', { p_limit: 20 });
  if (error) throw new Error(`follow-ups failed: ${error.message}`);
  let sent = 0;
  for (const row of data ?? []) {
    try {
      const content = (row.content ?? {}) as Record<string, Words>;
      const locale = pickLocale(row.language && content[row.language] ? row.language : 'en');
      const words = content[locale];
      if (!words?.title || !words.body || !words.primaryLabel) continue;
      const email = renderRecoveredEmail({
        locale,
        title: words.title,
        body: words.body,
        button: words.primaryLabel,
        // Opens the phone app, where the message itself is waiting with the recipe behind its button.
        link: OPEN_APP_URL,
        unsubscribe: unsubscribeLinks(functionsBase, row.user_id, row.unsubscribe_token, locale),
      });
      const ok = await send(admin, {
        kind: 'recovered',
        dedupeKey: row.id,
        userId: row.user_id,
        to: row.email,
        email,
        bcc: teamCopy(),
      });
      if (ok) sent++;
    } catch (err) {
      console.error('[recovery] follow-up not sent', row.id, err);
    }
  }
  return sent;
}
