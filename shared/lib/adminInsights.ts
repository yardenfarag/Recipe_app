export type InsightEvent = {
  name: string;
  properties: Record<string, unknown>;
  created_at: string;
  user_id: string | null;
  guest_install_id: string | null;
  country?: string | null;
};

export type InsightFailure = {
  action: string;
  status: string;
  platform: string | null;
  extraction_source: string | null;
  error_message: string | null;
  created_at: string;
};

export type RankedItem = { label: string; count: number };

export type InsightSummary = {
  events: number;
  signedInPeople: number;
  guestInstalls: number;
  byName: RankedItem[];
  snapSources: RankedItem[];
  snapModes: RankedItem[];
  saveFrom: RankedItem[];
  paywallTriggers: RankedItem[];
  /** Answers to "How did you hear about Pinch?" in onboarding. */
  heardAbout: RankedItem[];
  locales: RankedItem[];
  countries: RankedItem[];
  webIntro: {
    visits: number;
    visitors: number;
    appStoreClicks: number;
    playStoreClicks: number;
    continueClicks: number;
  };
  days: RankedItem[];
  recent: { when: string; name: string; country: string; detail: string }[];
};

export const INSIGHT_RANGES = [7, 14, 30, 90] as const;
export type InsightRange = (typeof INSIGHT_RANGES)[number];

/** Start of the window, inclusive, in local time. */
export function insightSince(days: number, now = new Date()): string {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return start.toISOString();
}

/** English name for an ISO country code. Missing codes stay "Unknown". */
export function countryLabel(code: string | null | undefined): string {
  const normalized = code?.trim().toUpperCase() ?? '';
  if (!/^[A-Z]{2}$/.test(normalized)) return 'Unknown';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(normalized) ?? normalized;
  } catch {
    return normalized;
  }
}

function prop(properties: Record<string, unknown>, key: string): string {
  const value = properties[key];
  return typeof value === 'string' && value.trim() ? value : 'unknown';
}

function tally(rows: { label: string }[]): RankedItem[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.label, (counts.get(row.label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${month}-${day}`;
}

function eventDayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return dayKey(date);
}

function detailFor(event: InsightEvent): string {
  const properties = event.properties ?? {};
  if (event.name === 'recipe_extracted') {
    const recipePlatform = properties.recipe_platform;
    const from = typeof recipePlatform === 'string' && recipePlatform.trim() ? ` · ${recipePlatform}` : '';
    return `${prop(properties, 'source')} · ${prop(properties, 'mode')}${from}`;
  }
  if (event.name === 'recipe_saved') return prop(properties, 'from');
  if (event.name === 'paywall_viewed') return prop(properties, 'trigger');
  if (event.name === 'onboarding_completed') {
    return `${prop(properties, 'locale')} · ${prop(properties, 'platform')}`;
  }
  if (event.name === 'app_shared') {
    return `${prop(properties, 'outcome')} · ${prop(properties, 'platform')}`;
  }
  if (event.name === 'heard_about') {
    return `${prop(properties, 'source')} · ${prop(properties, 'platform')}`;
  }
  if (event.name === 'web_intro_viewed') {
    const source = properties.utm_source;
    return typeof source === 'string' && source.trim() ? `visit · ${source}` : 'visit';
  }
  if (event.name === 'web_intro_clicked') return prop(properties, 'action');
  if (event.name === 'recipe_share_started') return prop(properties, 'kind');
  if (event.name === 'recipe_shared') return `${prop(properties, 'kind')} · ${prop(properties, 'outcome')}`;
  if (event.name === 'collection_shared') return prop(properties, 'outcome');
  if (event.name === 'collection_link_opened') return prop(properties, 'at');
  if (event.name === 'collection_save_tapped') return `${prop(properties, 'what')} · ${prop(properties, 'at')}`;
  if (event.name === 'share_link_opened' || event.name === 'share_save_tapped') return prop(properties, 'at');
  return '';
}

/** Counts and rankings for the admin insights page. Identifiers are not returned. */
export function summarizeInsights(
  events: InsightEvent[],
  now = new Date(),
  dayCount: InsightRange | number = 14,
): InsightSummary {
  const signedIn = new Set<string>();
  const guests = new Set<string>();
  for (const event of events) {
    if (event.user_id) signedIn.add(event.user_id);
    else if (event.guest_install_id) guests.add(event.guest_install_id);
  }

  const extracted = events.filter((event) => event.name === 'recipe_extracted');
  const saved = events.filter((event) => event.name === 'recipe_saved');
  const paywall = events.filter((event) => event.name === 'paywall_viewed');
  const onboarded = events.filter((event) => event.name === 'onboarding_completed');
  const heard = events.filter((event) => event.name === 'heard_about');
  const introViews = events.filter((event) => event.name === 'web_intro_viewed');
  const introClicks = events.filter((event) => event.name === 'web_intro_clicked');
  const introVisitors = new Set<string>();
  for (const event of introViews) {
    if (event.user_id) introVisitors.add(`user:${event.user_id}`);
    else if (event.guest_install_id) introVisitors.add(`guest:${event.guest_install_id}`);
  }

  const days: RankedItem[] = [];
  for (let offset = dayCount - 1; offset >= 0; offset -= 1) {
    const date = new Date(now);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - offset);
    const label = dayKey(date);
    const count = events.filter((event) => eventDayKey(event.created_at) === label).length;
    days.push({ label, count });
  }

  return {
    events: events.length,
    signedInPeople: signedIn.size,
    guestInstalls: guests.size,
    byName: tally(events.map((event) => ({ label: event.name }))),
    snapSources: tally(extracted.map((event) => ({ label: prop(event.properties ?? {}, 'source') }))),
    snapModes: tally(extracted.map((event) => ({ label: prop(event.properties ?? {}, 'mode') }))),
    saveFrom: tally(saved.map((event) => ({ label: prop(event.properties ?? {}, 'from') }))),
    paywallTriggers: tally(
      paywall.map((event) => ({ label: prop(event.properties ?? {}, 'trigger') })),
    ),
    heardAbout: tally(heard.map((event) => ({ label: prop(event.properties ?? {}, 'source') }))),
    locales: tally(onboarded.map((event) => ({ label: prop(event.properties ?? {}, 'locale') }))),
    countries: tally(events.map((event) => ({ label: countryLabel(event.country) }))),
    webIntro: {
      visits: introViews.length,
      visitors: introVisitors.size,
      appStoreClicks: introClicks.filter(
        (event) => prop(event.properties ?? {}, 'action') === 'app_store',
      ).length,
      playStoreClicks: introClicks.filter(
        (event) => prop(event.properties ?? {}, 'action') === 'play_store',
      ).length,
      continueClicks: introClicks.filter(
        (event) => prop(event.properties ?? {}, 'action') === 'continue',
      ).length,
    },
    days,
    recent: [...events]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 80)
      .map((event) => ({
        when: event.created_at,
        name: event.name,
        country: countryLabel(event.country),
        detail: detailFor(event),
      })),
  };
}

export type FailureGroup = RankedItem & { sample: string };

export function summarizeFailures(rows: InsightFailure[]): {
  failed: number;
  byAction: RankedItem[];
  byMessage: FailureGroup[];
  recent: { when: string; action: string; status: string; where: string; message: string }[];
} {
  const failed = rows.filter(
    // A check that said no ("not food", "spam") did its job; its message is the reason, not an error.
    (row) => row.status === 'failed' || row.status === 'error' || (row.status !== 'rejected' && Boolean(row.error_message)),
  );
  return {
    failed: failed.length,
    byAction: tally(failed.map((row) => ({ label: row.action }))),
    byMessage: tally(
      failed.map((row) => ({
        label: row.error_message?.trim() || row.status,
      })),
    )
      .slice(0, 8)
      .map((item) => ({ ...item, sample: item.label })),
    recent: [...failed]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 40)
      .map((row) => ({
        when: row.created_at,
        action: row.action,
        status: row.status,
        where: [row.platform, row.extraction_source].filter(Boolean).join(' · ') || '—',
        message: row.error_message?.trim() || '—',
      })),
  };
}
