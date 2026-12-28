/**
 * The admin Logs page: one line per thing a person asked Pinch to do (`admin_action_log`). What each action and result
 * is called, and which actions each filter covers. Admin pages are English only.
 */
import { featureName, formatUsd, humanize, num } from './adminDashboard';
import { platformName } from './adminDashboardView';
import { blockedLines } from './blockedSave';
import type { RecipeEditBlockReason } from './supabase/saveRecipeEdit';

export type ActionLogRow = {
  key: string;
  at: string;
  action: string;
  status: string;
  /** Something the server did by itself after an action, not something the person asked for. */
  background: boolean;
  user_id: string | null;
  email: string | null;
  is_admin: boolean;
  guest_install_id: string | null;
  /** The recipe or event it was about, when the record says. */
  title: string | null;
  detail: string | null;
  platform: string | null;
  source: string | null;
  language: string | null;
  variant: string | null;
  message: string | null;
  credits: number | null;
  cost_usd: number | null;
  duration_ms: number | null;
  /** A save the content check blocked. `text` is null for one from before 2026-12-23, and never has the spam rows. */
  blocked?: {
    reasons: RecipeEditBlockReason[] | null;
    text: { field: string; index: number; text: string }[] | null;
  } | null;
};

export type ActionLogPage = {
  rows: ActionLogRow[];
  has_more: boolean;
  next_before: string | null;
  next_before_key: string | null;
};

export type ActionLogFilter = 'all' | 'extract' | 'remix' | 'translate' | 'ai' | 'sharing' | 'account';

export type ActionLogQuery = {
  search: string;
  filter: ActionLogFilter;
  background: boolean;
  includeAdmins: boolean;
};

export const ACTION_LOG_FILTERS: { key: ActionLogFilter; label: string; actions: string[] | null }[] = [
  { key: 'all', label: 'Everything', actions: null },
  { key: 'extract', label: 'Extractions', actions: ['extract', 'content_gate', 'repair'] },
  { key: 'remix', label: 'Remixes', actions: ['remix'] },
  { key: 'translate', label: 'Translations', actions: ['translate'] },
  {
    key: 'ai',
    label: 'Other AI',
    actions: ['ask', 'recipe_chat', 'invent', 'substitution', 'fridge_match', 'pantry_scan', 'recipe_edit_check', 'library_search'],
  },
  {
    key: 'sharing',
    label: 'Sharing',
    actions: [
      'share_recipe',
      'save_shared_recipe',
      'share_event',
      'household_list_added',
      'household_member_joined',
      'household_member_left',
      'household_member_removed',
    ],
  },
  { key: 'account', label: 'Account & purchases', actions: ['signup', 'purchase', 'contact_support'] },
];

/** Actions that are not AI runs; those are named by `featureName`. */
const ACTION_NAMES: Record<string, string> = {
  signup: 'Signed up',
  purchase: 'Bought credits',
  share_recipe: 'Shared a recipe',
  save_shared_recipe: 'Saved a shared recipe',
  share_event: 'Shared an event',
  cook_photo: 'Cooked, with a photo',
  contact_support: 'Wrote to support',
  household_list_added: 'Added to the household list',
  household_member_joined: 'Joined a household',
  household_member_left: 'Left a household',
  household_member_removed: 'Removed a household member',
  email_sent: 'Email sent',
  nudge_sent: 'Reminder sent',
};

export function actionLabel(action: string): string {
  return ACTION_NAMES[action] ?? featureName(action);
}

const WORKED = new Set(['ok', 'full', 'committed', 'published', 'existing']);
const BROKE = new Set(['error', 'failed', 'metering_error', 'compensation_pending', 'jev_failed', 'read_error']);
/** How Ask Pinch ended before writing anything (askPinch.ts). Each is free. */
const ASK_RESULTS: Record<string, string> = {
  read_ask: 'Asked questions first',
  read_refuse: 'Refused',
  read_import: 'Sent to import',
  read_error: "Couldn't read the ask",
};

/**
 * How a Pinchat question ended when it wasn't a plain answer (recipeChat/ask.ts). The row says how it ended and what it
 * cost, never what was asked.
 */
const CHAT_RESULTS: Record<string, string> = {
  fixed_words: 'Fixed safety text (word list)',
  fixed: 'Fixed safety text',
  declined: 'Not about cooking',
  photo_rejected: 'Photo not about cooking',
  photo_unclear: 'Photo too dark or blurry',
  photo_limit: 'Photo limit',
  abandoned: 'Closed before the end',
};

/** The result in a word or two. Green when it worked, red when it broke, grey for anything in between (a limit). */
export function actionResult(row: Pick<ActionLogRow, 'status'>): { text: string; tone: 'good' | 'bad' | undefined } {
  const { status } = row;
  if (status === 'ok' || status === 'full' || status === 'committed') return { text: 'OK', tone: 'good' };
  return { text: ASK_RESULTS[status] ?? CHAT_RESULTS[status] ?? humanize(status), tone: WORKED.has(status) ? 'good' : BROKE.has(status) ? 'bad' : undefined };
}

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** What it was about, on one line: "Tomato soup · TikTok · from video". */
export function actionDetails(row: ActionLogRow): string {
  return [
    row.title ? `“${row.title}”` : null,
    row.platform && row.platform !== 'unknown' ? platformName(row.platform) : null,
    row.source ? `from ${humanize(row.source).toLowerCase()}` : null,
    row.variant ? humanize(row.variant) : null,
    row.language ? `to ${languageName(row.language)}` : null,
    row.detail ? row.detail.replaceAll('_', ' ') : null,
    num(row.credits) > 0 ? `${num(row.credits)} ${num(row.credits) === 1 ? 'credit' : 'credits'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Why a save was blocked, one line per place: `Step 1, unsafe: “Add to crockpot”`. */
export function actionBlocked(row: Pick<ActionLogRow, 'blocked'>): string[] {
  return blockedLines(row.blocked?.reasons ?? [], ({ field, index }) =>
    row.blocked?.text?.find((blocked) => blocked.field === field && blocked.index === index)?.text,
  );
}

/** Who did it: their email, else their id, else "Guest" and the start of the install id. */
export function actionWho(row: Pick<ActionLogRow, 'email' | 'user_id' | 'guest_install_id'>): string {
  if (row.email) return row.email;
  if (row.user_id) return row.user_id;
  return row.guest_install_id ? `Guest ${row.guest_install_id.slice(0, 8)}` : 'Deleted account or server';
}

/** "0.4s", "12s", "1m 5s"; a dash for things that were not timed. */
export function actionDuration(ms: number | null): string {
  if (ms == null) return '—';
  const seconds = ms / 1000;
  if (seconds < 10) return `${seconds.toFixed(1)}s`;
  const whole = Math.round(seconds);
  return whole < 60 ? `${whole}s` : `${Math.floor(whole / 60)}m ${whole % 60}s`;
}

export function actionCost(cost: number | null): string {
  return num(cost) > 0 ? formatUsd(num(cost)) : '—';
}
