/** What the bug-fixing job on GitHub may ask of us (ADR 056): the next bug, and to write down what became of it. */
import { HttpError } from '../core/httpError.ts';
import type { Db } from '../core/supabaseAdmin.ts';

/** Bugs handed out per day. Each costs a few dollars at most (fix-import-bugs.yml). */
const DAILY_BUGS = 3;

const OUTCOMES = ['proposed', 'cannot', 'failed'] as const;

export type BugRequest =
  | { action: 'take' }
  | { action: 'close'; id: string; outcome: (typeof OUTCOMES)[number]; prUrl: string | null; note: string | null };

export function parseBugRequest(raw: unknown): BugRequest {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (body.action === 'take') return { action: 'take' };
  const outcome = OUTCOMES.find((known) => known === body.outcome);
  const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
  const prUrl = typeof body.pr_url === 'string' && body.pr_url ? body.pr_url : null;
  if (body.action !== 'close' || !outcome || !id || (outcome === 'proposed' && !prUrl)) {
    throw new HttpError(400, 'invalid_input', 'Invalid request.');
  }
  return { action: 'close', id, outcome, prUrl, note: typeof body.note === 'string' ? body.note.slice(0, 500) : null };
}

export async function answerBugRequest(admin: Db, request: BugRequest): Promise<Record<string, unknown>> {
  if (request.action === 'take') {
    const { data, error } = await admin.rpc('take_import_bug', { p_daily: DAILY_BUGS });
    if (error) throw new Error(`take failed: ${error.message}`);
    return { status: 'ok', bug: data?.[0] ?? null };
  }
  const { data, error } = await admin.rpc('close_import_bug', {
    p_id: request.id,
    p_outcome: request.outcome,
    ...(request.prUrl ? { p_pr_url: request.prUrl } : {}),
    ...(request.note ? { p_note: request.note } : {}),
  });
  if (error) throw new Error(`close failed: ${error.message}`);
  return { status: 'ok', closed: data === true };
}
