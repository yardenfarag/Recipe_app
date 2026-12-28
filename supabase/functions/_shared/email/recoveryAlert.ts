// "Failed import" email to the team, one per case, once the recovery agent is done with it (PIN-251, ADR 055).
// It goes to support@pinch-app.io. Optional secret FAILED_IMPORT_ALERT_EMAIL: another address, or `none` to turn it off.
// It doesn't say who the cook is: the admin page does.
import { APP_URL, escapeHtml, type RenderedEmail } from './render.ts';
import { SUPPORT_INBOX } from './support.ts';

export interface RecoveryAlert {
  url: string;
  platform: string;
  failure_code: string;
  tries: number;
  agent_state: string;
  agent_finding: string | null;
  recipe_title: string | null;
  same_cooks: number;
}

const FAILED_IMPORTS_PAGE = `${APP_URL}/admin/imports`;

/** Reasons that lie with the post, so many cooks hitting them says nothing about Pinch. */
const NOT_OUR_BUG = new Set(['instagram_age_restricted', 'post_private', 'page_gone', 'site_blocked']);

const FINDINGS: Record<string, string> = {
  needs_screenshots: 'Pinch could not get this one. If you can open the link, import screenshots of the recipe with your account and send it from the page.',
  incomplete: 'The link opens now, but Pinch found no whole recipe in it. Check whether there is one.',
  bug: 'It broke on our side again when Pinch retried it. This looks like a bug to fix. If the bug-fixing agent finds a fix, you get a pull request to check.',
};

export function recoveryAlertRecipient(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim();
  if (value.toLowerCase() === 'none') return null;
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) ? value : SUPPORT_INBOX;
}

export function renderRecoveryAlert(row: RecoveryAlert): RenderedEmail {
  const ready = row.agent_state === 'prepared';
  const title = (row.recipe_title ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const subject = ready ? `Recipe ready to send: ${title}` : 'A cook is waiting for a recipe';
  const text = [
    ready
      ? `A cook couldn't import a link. Pinch got the recipe: ${title}. Nothing is sent until you approve it.`
      : `A cook couldn't import a link. ${FINDINGS[row.agent_finding ?? ''] ?? FINDINGS.needs_screenshots}`,
    row.same_cooks > 1
      ? `${row.same_cooks} cooks hit this problem in the last 7 days.${NOT_OUR_BUG.has(row.failure_code) ? '' : ' It may be a bug in Pinch.'}`
      : null,
    `Link: ${row.url}\nReason: ${row.failure_code.replace(/_/g, ' ')}\nTries: ${row.tries}`,
    `Open it: ${FAILED_IMPORTS_PAGE}`,
  ].filter((part) => part !== null).join('\n\n');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body><div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;white-space:pre-wrap;word-break:break-word;">${escapeHtml(text)}</div></body></html>`;
  return { subject, html, text };
}
