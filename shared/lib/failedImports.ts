/**
 * The admin page of failed imports (PIN-251, ADR 054): links a cook couldn't import, and what an admin sends to make it
 * good. The page is in English only, like every admin page; the words a cook reads are in the cook's own language.
 */
import type { Ingredient, Instruction } from '../types/recipe';
import { type LocalizedContent, MESSAGE_LIMITS } from './inAppMessages';

export type AgentState = 'waiting' | 'working' | 'prepared' | 'needs_you';

/** Where the bug-fixing agent is (`import_bugs`). */
export type BugState = 'new' | 'working' | 'proposed' | 'cannot';

/** The recipe the recovery agent prepared (ADR 055), as much of it as the page shows. */
export type PreparedRecipe = {
  title: string;
  image_url: string | null;
  servings: number;
  ingredients: Ingredient[];
  instructions: Instruction[];
};

export type FailedImportStatus = 'open' | 'worked' | 'sent' | 'dismissed';

/** One cook and one link, however many times they tried it (`admin_failed_imports`). */
export type FailedImport = {
  id: string;
  user_id: string;
  email: string | null;
  is_admin: boolean;
  url: string;
  platform: string;
  failure_code: string;
  error_message: string | null;
  /** The app's language when it failed; null from old app builds. */
  language: string | null;
  tries: number;
  first_failed_at: string;
  last_failed_at: string;
  status: FailedImportStatus;
  closed_at: string | null;
  recipe_id: string | null;
  recipe_title: string | null;
  message_id: string | null;
  seen_at: string | null;
  clicked_at: string | null;
  agent_state: AgentState;
  agent_finding: string | null;
  /** The bug in our code behind it, when the agent could say where it broke (ADR 056). */
  bug_state: BugState | null;
  bug_pr_url: string | null;
  /** Why there is no fix. */
  bug_note: string | null;
  proposal: PreparedRecipe | null;
  /** The page it was read from, when that isn't the cook's link. */
  proposal_from: string | null;
  /** The agent's own words on why it is the same recipe. */
  proposal_reason: string | null;
  /** Cooks who hit the same problem in the last 7 days, this one included. Null on a closed case. */
  same_cooks: number | null;
  /** When the message also went by email. */
  emailed_at: string | null;
};

const CAUSES: Record<string, string> = {
  instagram_age_restricted: 'Instagram limits this post by age',
  post_private: 'The post is private or was deleted',
  page_gone: 'The page no longer exists',
  site_blocked: "The site doesn't let apps read it",
  site_busy: 'The site was having trouble',
  site_unreachable: "Couldn't reach the site",
  source_timeout: 'The site took too long to answer',
  source_unavailable: "Couldn't load the post",
  rate_limited: 'Too many requests at the time',
  page_unreadable: "Couldn't read a recipe on the page",
  try_again: 'Something broke while Pinch was reading it',
};

/** Why it failed, in words. A code added later shows as it is. */
export function failedImportCause(code: string): string {
  return CAUSES[code] ?? code.replace(/_/g, ' ');
}

/** Reasons that lie with the post, so many cooks hitting them says nothing about Pinch. */
const NOT_OUR_BUG = new Set(['instagram_age_restricted', 'post_private', 'page_gone', 'site_blocked']);

const FINDINGS: Record<string, string> = {
  needs_screenshots: "Pinch couldn't get this one. If you can open the link, import screenshots of it with your account, then pick the recipe below.",
  incomplete: 'The link opens now, but Pinch found no whole recipe in it. Check whether there is one.',
  bug: 'It broke on our side again when Pinch retried it. This looks like a bug to fix.',
};

/** Where the recovery agent is with an open case: a short label for the list, and a sentence for the panel. */
export function agentStatus(row: Pick<FailedImport, 'agent_state' | 'agent_finding'>): { label: string; text: string; tone?: 'good' | 'bad' } {
  if (row.agent_state === 'prepared') return { label: 'Recipe ready', text: 'Pinch got the recipe. Check it against the link.', tone: 'good' };
  if (row.agent_state === 'needs_you') {
    const text = FINDINGS[row.agent_finding ?? ''] ?? FINDINGS.needs_screenshots;
    return row.agent_finding === 'bug' ? { label: 'Looks like a bug', text, tone: 'bad' } : { label: 'Needs you', text };
  }
  if (row.agent_state === 'working') return { label: 'Looking now', text: 'Pinch is trying to get the recipe right now.' };
  return { label: 'Pinch will look', text: 'Pinch tries to get the recipe within the hour. You can also pick one yourself.' };
}

/** Where the fix is, for a case that broke on a bug of ours, or null. */
export function bugFix(
  row: Pick<FailedImport, 'agent_state' | 'agent_finding' | 'bug_state' | 'bug_pr_url' | 'bug_note'>,
): { text: string; link: string | null; note: string | null } | null {
  if (row.agent_state !== 'needs_you' || row.agent_finding !== 'bug') return null;
  if (row.bug_state === 'proposed') {
    return { text: 'A fix is ready to check. After you merge it, press Look again.', link: row.bug_pr_url, note: null };
  }
  if (row.bug_state === 'new') return { text: 'The bug-fixing agent will look at it soon.', link: null, note: null };
  if (row.bug_state === 'working') return { text: 'The bug-fixing agent is working on it.', link: null, note: null };
  if (!row.bug_state) return { text: "Pinch couldn't tell where in the code it broke. It needs a person.", link: null, note: null };
  return { text: "The agent couldn't fix this one. It needs a person.", link: null, note: row.bug_note };
}

/** Said when several cooks hit the same problem, or null. */
export function sameProblem(row: Pick<FailedImport, 'same_cooks' | 'failure_code'>): string | null {
  if (!row.same_cooks || row.same_cooks < 2) return null;
  return `${row.same_cooks} cooks hit this in the last 7 days.${NOT_OUR_BUG.has(row.failure_code) ? '' : ' It may be a bug in Pinch.'}`;
}

/** What became of a closed case, and whether the cook has seen the message. */
export function failedImportOutcome(row: FailedImport): { text: string; tone?: 'good' } {
  if (row.status === 'worked') return { text: 'Worked on a later try', tone: 'good' };
  if (row.status === 'dismissed') return { text: 'Set aside' };
  if (row.status !== 'sent') return { text: 'Waiting' };
  if (row.clicked_at) return { text: 'Sent, opened by the cook', tone: 'good' };
  if (row.seen_at) return { text: 'Sent, seen by the cook', tone: 'good' };
  return { text: row.emailed_at ? 'Sent, not seen yet, emailed' : 'Sent, not seen yet' };
}

/** A link safe to open from the page. A cook typed it, so anything but a web address is shown as plain text. */
export function openableLink(url: string): string | null {
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

/** The languages of the message: the cook's first, then English, which every message needs. */
export function messageLanguages(language: string | null): string[] {
  return language && language !== 'en' && language in MESSAGES ? [language, 'en'] : ['en'];
}

const MESSAGES: Record<string, (title: string) => Required<Pick<LocalizedContent, 'title' | 'body' | 'primaryLabel'>>> = {
  en: (title) => ({
    title: 'Your recipe is here',
    body: `The link you tried didn't work, so we added “${title}” to your Library. It's on us.`,
    primaryLabel: 'Open the recipe',
  }),
  he: (title) => ({
    title: 'המתכון שלך כאן',
    body: `הקישור שניסית לייבא לא עבד, אז הוספנו את “${title}” למתכונים שלך. עלינו.`,
    primaryLabel: 'לפתיחת המתכון',
  }),
  ar: (title) => ({
    title: 'وصفتك هنا',
    body: `الرابط الذي جرّبته لم يعمل، لذلك أضفنا “${title}” إلى وصفاتك مجانًا.`,
    primaryLabel: 'افتح الوصفة',
  }),
  ru: (title) => ({
    title: 'Ваш рецепт здесь',
    body: `Ссылка не сработала, поэтому мы добавили «${title}» в ваши рецепты. Бесплатно.`,
    primaryLabel: 'Открыть рецепт',
  }),
  es: (title) => ({
    title: 'Tu receta ya está aquí',
    body: `El enlace que probaste no funcionó, así que añadimos «${title}» a tus recetas. Invita Pinch.`,
    primaryLabel: 'Abrir la receta',
  }),
};

/** The message to start from. `titles` are the recipe's titles by language; its own title stands in for a missing one. */
export function defaultMessage(
  language: string | null,
  title: string,
  titles: Record<string, string> = {},
): Record<string, LocalizedContent> {
  return Object.fromEntries(
    messageLanguages(language).map((code) => [code, MESSAGES[code](titles[code]?.trim() || title)]),
  );
}

/** The words as they are sent, or what is wrong with them. */
export function checkMessage(
  content: Record<string, LocalizedContent>,
): { content: Record<string, LocalizedContent>; error: null } | { content: null; error: string } {
  const clean: Record<string, LocalizedContent> = {};
  for (const [code, words] of Object.entries(content)) {
    const title = words.title.trim();
    const body = words.body.trim();
    const primaryLabel = words.primaryLabel?.trim() ?? '';
    if (!title || !body || !primaryLabel) {
      return { content: null, error: 'Fill in the title, the text and the button in every language shown.' };
    }
    if (title.length > MESSAGE_LIMITS.title || body.length > MESSAGE_LIMITS.body || primaryLabel.length > MESSAGE_LIMITS.label) {
      return {
        content: null,
        error: `Too long: a title takes ${MESSAGE_LIMITS.title} characters, the text ${MESSAGE_LIMITS.body} and the button ${MESSAGE_LIMITS.label}.`,
      };
    }
    clean[code] = { title, body, primaryLabel };
  }
  return { content: clean, error: null };
}

const SEND_ERRORS: Record<string, string> = {
  case_closed: 'This one is already closed. Refresh to see what happened.',
  case_not_found: 'This one is no longer kept (30 days after the last try).',
  recipe_not_found: "Couldn't find that recipe in your Library.",
  recipe_incomplete: 'That recipe is incomplete. Fill in what is missing first.',
  recipe_adapted: 'That recipe was remixed or changed for your kitchen. Go back to the original first.',
};

/** The database's refusal in words, or null for anything else. */
export function failedImportError(err: unknown): string | null {
  const message = typeof err === 'object' && err !== null && 'message' in err ? String(err.message) : '';
  return SEND_ERRORS[message] ?? null;
}
