import { humanize, num } from './adminDashboard';

/** Who Pinchat is on for (PIN-245): the launch switch. */
export const CHAT_ACCESS = ['off', 'admins', 'web', 'everyone'] as const;
export type ChatAccess = (typeof CHAT_ACCESS)[number];

export const CHAT_OVERVIEW_RANGES = [7, 30, 90] as const;
export type ChatOverviewRange = (typeof CHAT_OVERVIEW_RANGES)[number];

/** `admin_recipe_chat_overview`: counts only. No question, answer or photo is in it. */
export type ChatOverview = {
  days: number;
  access: ChatAccess;
  access_changed_at: string | null;
  questions: number;
  cooks: number;
  with_photo: number;
  cost_usd: number;
  cost_per_answer_usd: number | null;
  first_words_ms: number | null;
  first_words_ms_slow: number | null;
  by_status: { status: string; count: number }[];
  votes_up: number;
  votes_down: number;
  votes_by_model: { model: string; up: number; down: number }[];
  reports: number;
};

/** One "Report this answer": what the cook chose to send. */
export type ChatReport = {
  id: string;
  created_at: string;
  email: string | null;
  recipe_kind: 'library' | 'hub' | 'share';
  recipe_ref: string | null;
  recipe_title: string | null;
  question: string;
  answer: string;
  note: string | null;
  has_photo: boolean;
  model: string;
  outcome: string;
  language: string;
  /** The question and answer are what the server sent, not something typed into the request. */
  text_verified: boolean;
};

export const CHAT_ACCESS_NAMES: Record<ChatAccess, string> = { off: 'Off', admins: 'Admins only', web: 'Web only', everyone: 'Everyone' };

/** The places that put Pinchat in front of cooks who are not admins. The confirmation marks these as the risky ones. */
export function opensChatToCooks(access: ChatAccess): boolean {
  return access === 'web' || access === 'everyone';
}

/** What changing the switch does, in the words of the confirmation. */
export const CHAT_ACCESS_EFFECTS: Record<ChatAccess, string> = {
  off: 'Nobody sees the button, admins included. Conversations already on a device stay there until they expire.',
  admins: 'Only admin accounts see the button and can ask. Everyone else sees nothing.',
  web:
    'In the web app, every signed-in cook can ask, and guests see the button and are asked to sign in. In the phone apps, only admin accounts see it. Do this only after the privacy policy says what Pinchat sends to AI services.',
  everyone:
    'In the web app and the phone apps, every signed-in cook can ask, and guests see the button and are asked to sign in. Do this only after the privacy policy and the store privacy answers say what Pinchat sends to AI services.',
};

const STATUS_NAMES: Record<string, string> = {
  ok: 'Answered',
  fixed_words: 'Our own text, from the question’s words',
  fixed: 'Our own text, from the safety check',
  declined: 'Declined: not about cooking',
  photo_rejected: 'Photo turned away',
  photo_unclear: 'Photo too unclear to read',
  error: 'Failed',
  abandoned: 'Stopped by the cook',
};

/** How a question ended, in plain words. */
export function chatStatusName(status: string): string {
  return STATUS_NAMES[status] ?? humanize(status);
}

export function chatStatusRows(overview: ChatOverview): { label: string; value: number }[] {
  return overview.by_status.map((row) => ({ label: chatStatusName(row.status), value: num(row.count) }));
}

/** "1.4 s", or a dash when nothing was timed. */
export function chatSeconds(ms: number | null | undefined): string {
  return ms == null ? '—' : `${(num(ms) / 1000).toFixed(1)} s`;
}

/** Where the reported recipe is, as an app path. Null for a shared link: its address is a key, and is not kept. */
export function chatReportPath(report: Pick<ChatReport, 'recipe_kind' | 'recipe_ref'>): string | null {
  if (!report.recipe_ref) return null;
  if (report.recipe_kind === 'hub') return `/hub/${report.recipe_ref}`;
  return null;
}

export const CHAT_RECIPE_KINDS: Record<ChatReport['recipe_kind'], string> = { library: 'Their Library', hub: 'Hub', share: 'Shared link' };
