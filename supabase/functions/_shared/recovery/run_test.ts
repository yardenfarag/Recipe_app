import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import type { Db } from '../core/supabaseAdmin.ts';
import { recoveryAlertRecipient, renderRecoveryAlert } from '../email/recoveryAlert.ts';
import type { sendOnce } from '../email/send.ts';
import { alertAdmins, emailUnseen, recoverDueCases } from './run.ts';

type Sent = Parameters<typeof sendOnce>[1];
type Update = { table: string; values: Record<string, unknown>; filters: Record<string, unknown> };

/** Each rpc answers from its own queue of results; updates and inserts are recorded. */
function fakeAdmin(rows: Record<string, unknown[][]>) {
  const updates: Update[] = [];
  const inserts: Record<string, unknown>[] = [];
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const admin = {
    rpc: (name: string, args: Record<string, unknown>) => (calls.push({ name, args }), Promise.resolve({ data: rows[name]?.shift() ?? [], error: null })),
    from: (table: string) => ({
      update(values: Record<string, unknown>) {
        const entry: Update = { table, values, filters: {} };
        updates.push(entry);
        const query = {
          eq: (column: string, value: unknown) => ((entry.filters[column] = value), query),
          then: (done: (r: { error: null }) => void) => done({ error: null }),
        };
        return query;
      },
      insert(row: Record<string, unknown>) {
        inserts.push(row);
        const answer = { data: { id: 'log' }, error: null };
        return { select: () => ({ single: () => Promise.resolve(answer), maybeSingle: () => Promise.resolve(answer) }), then: (done: (r: unknown) => void) => done(answer) };
      },
    }),
  };
  return { admin: admin as unknown as Db, updates, inserts, calls };
}
function outbox(result = true) {
  const sent: Sent[] = [];
  const send = ((_admin: Db, input: Sent) => (sent.push(input), Promise.resolve(result))) as typeof sendOnce;
  return { sent, send };
}

const claimed = { id: 'c1', url: 'https://x.example/a', platform: 'web', failure_code: 'site_busy', runs: 1, cost_usd: 0.01 };

Deno.test('a case keeps its recipe, its cost and its state, and the log row names no link', async () => {
  const { admin, updates, inserts } = fakeAdmin({ claim_failed_import: [[claimed]] });
  const counts = await recoverDueCases(admin, {
    read: (_url, spend) => {
      spend.pageReaderCostUsd += 0.005;
      return Promise.resolve({ ok: true, recipe: { title: 'Cake', ingredients: [] } });
    },
    search: () => Promise.resolve([]),
    decide: () => Promise.reject(new Error('unused')),
  });
  assertEquals(counts, { prepared: 1, needs_you: 0, waiting: 0 });
  assertEquals(updates.length, 1);
  assertEquals(updates[0].filters, { id: 'c1', agent_state: 'working' });
  assertEquals(updates[0].values.agent_state, 'prepared');
  assertEquals(updates[0].values.agent_cost_usd, 0.015);
  assertEquals((updates[0].values.proposal as { title: string }).title, 'Cake');
  assertEquals(JSON.stringify(inserts).includes('x.example'), false);
});

Deno.test('a bug of ours is filed without the link', async () => {
  const { admin, calls } = fakeAdmin({ claim_failed_import: [[{ ...claimed, runs: 2 }]] });
  const bug = { platform: 'web', kind: 'TypeError', message: null, frames: ['a (_shared/a.ts:1)'] };
  await recoverDueCases(admin, {
    read: () => Promise.resolve({ ok: false, code: 'try_again', error: 'broke on https://x.example/a', bug }),
    search: () => Promise.resolve([]),
    decide: () => Promise.reject(new Error('unused')),
  });
  const filed = calls.filter((c) => c.name === 'record_import_bug');
  assertEquals(filed.map((c) => c.args), [{ p_case_id: 'c1', p_fingerprint: 'TypeError a (_shared/a.ts)', p_report: bug }]);
});

const alertRow = {
  id: 'c1', url: 'https://x.example/<b>', platform: 'web', failure_code: 'site_busy', tries: 3,
  agent_state: 'needs_you', agent_finding: 'bug', recipe_title: null, same_cooks: 3,
};

Deno.test('the team hears once per case', async () => {
  const { admin, updates } = fakeAdmin({ failed_imports_to_alert: [[alertRow]] });
  const { sent, send } = outbox();
  assertEquals(await alertAdmins(admin, send), 1);
  assertEquals([sent[0].kind, sent[0].dedupeKey, sent[0].to], ['support', 'failed-import/c1', 'support@pinch-app.io']);
  assertEquals(updates[0].filters, { id: 'c1' });
  assertEquals(typeof updates[0].values.alerted_at, 'string');
});

Deno.test('the alert says what is needed, flags several cooks, and escapes the link', () => {
  const bug = renderRecoveryAlert(alertRow);
  assertStringIncludes(bug.text, 'a bug to fix');
  assertStringIncludes(bug.text, '3 cooks hit this problem in the last 7 days. It may be a bug in Pinch.');
  assertEquals(bug.html.includes('<b>'), false);
  const ready = renderRecoveryAlert({ ...alertRow, agent_state: 'prepared', agent_finding: null, recipe_title: 'Cake', same_cooks: 1 });
  assertEquals(ready.subject, 'Recipe ready to send: Cake');
  assertEquals(ready.text.includes('cooks hit'), false);
  assertEquals(renderRecoveryAlert({ ...alertRow, failure_code: 'instagram_age_restricted' }).text.includes('may be a bug'), false);
  assertEquals(recoveryAlertRecipient('none'), null);
});

const followup = {
  id: 'c1', user_id: 'u1', email: 'cook@x.example', language: 'he', unsubscribe_token: 'a'.repeat(64),
  content: { en: { title: 'Here', body: 'Cake', primaryLabel: 'Open' }, he: { title: 'הנה', body: 'העוגה', primaryLabel: 'לפתוח' } },
};

Deno.test('an unseen message goes by email in the approved words, once, with an unsubscribe link', async () => {
  const { admin } = fakeAdmin({ failed_import_followups: [[followup]] });
  const { sent, send } = outbox();
  assertEquals(await emailUnseen(admin, 'https://p.example', send), 1);
  const [mail] = sent;
  assertEquals([mail.kind, mail.dedupeKey, mail.to, mail.email.subject], ['recovered', 'c1', 'cook@x.example', 'הנה']);
  assertStringIncludes(mail.email.html, 'העוגה');
  assertStringIncludes(mail.email.html, 'https://pinch-app.io/app/join/');
  assertEquals(mail.email.unsubscribe !== undefined, true);
  assertEquals(mail.bcc?.length, 1);
});
