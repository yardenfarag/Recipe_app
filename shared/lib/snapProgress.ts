import { detectPlatform } from './platformUrls';

/**
 * The Snap wait: a progress ring, what Pinch is doing and a countdown. A link, photo or PDF import says which stage it
 * is in (PIN-200), and the ring and a list of steps follow that. Everything else answers once, at the end, so the ring follows how
 * long that kind of job usually takes, measured from `ai_usage_events.duration_ms`. The countdown is always that
 * estimate.
 */

export type SnapTimingKind =
  | 'tiktok'
  | 'instagram'
  | 'youtube'
  | 'facebook'
  | 'pinterest'
  | 'web'
  | 'photo'
  | 'pdf'
  | 'invent'
  /** Remix 2.0 (PIN-204): a few takes made side by side, each checked against the remix's rules. */
  | 'remix'
  /** A recipe opened in another language than the app's, translated while the cook waits. */
  | 'translate';

/**
 * Seconds. `usual` is about the median and `slow` about the 90th percentile of successful imports. The links come
 * from 30 days of `ai_usage_events` up to 2026-11-21. Facebook had too few rows and borrows Instagram's numbers;
 * photo, PDF and Guess the recipe are estimates until they are measured. A PDF with text reads about as fast as a web
 * page; a scanned one goes to the photo model page by page, so it is slower than one photo (PIN-72).
 */
export const SNAP_TIMINGS: Record<SnapTimingKind, { usual: number; slow: number }> = {
  tiktok: { usual: 17, slow: 28 },
  instagram: { usual: 19, slow: 36 },
  facebook: { usual: 19, slow: 36 },
  // Not measured yet (PIN-70): a pin page, then usually the site it links to. Video pins are slower but rarer.
  pinterest: { usual: 11, slow: 20 },
  youtube: { usual: 13, slow: 30 },
  web: { usual: 9, slow: 13 },
  photo: { usual: 12, slow: 22 },
  pdf: { usual: 15, slow: 35 },
  invent: { usual: 10, slow: 18 },
  // PIN-204: a short planning call, then 3 takes on GPT-6.2 Sol in parallel, then the rule check. Production, 2–4 Dec
  // 2026: 17–25 s typical; the server stops waiting for late takes at 30 s.
  remix: { usual: 22, slow: 34 },
  // PIN-205: 8.4 s on average over 56 real Hub recipes (12 Dec 2026). `slow` is an estimate until it is measured.
  translate: { usual: 8, slow: 15 },
};

/** The progress when the countdown reaches zero. After that it only creeps, and never fills until the answer. */
export const PROGRESS_AT_COUNTDOWN_END = 0.9;
/** The most the ring ever shows before the answer. */
export const PROGRESS_CEILING = 0.97;

/** Which timing a Snap uses. A link that isn't a known platform is read as a web page. A PDF is only ever a Snap. */
export function snapTimingKind(
  intent: 'extract' | 'invent',
  url: string | null | undefined,
  pdf = false,
): SnapTimingKind {
  if (pdf) return 'pdf';
  if (intent === 'invent') return 'invent';
  if (!url) return 'photo';
  const platform = detectPlatform(url);
  if (
    platform === 'tiktok' ||
    platform === 'instagram' ||
    platform === 'youtube' ||
    platform === 'facebook' ||
    platform === 'pinterest'
  ) {
    return platform;
  }
  return 'web';
}

/**
 * Where the countdown starts: halfway between the usual time and the slow case, so about 3 in 4 imports finish
 * before it runs out. Counting to the median would run out for half of them.
 */
export function countdownSeconds(kind: SnapTimingKind): number {
  const { usual, slow } = SNAP_TIMINGS[kind];
  return usual + (slow - usual) / 2;
}

/** How full the ring is, 0 to 0.97, after this many seconds. It eases out, and never goes backwards. */
export function snapProgressAt(kind: SnapTimingKind, elapsedSeconds: number): number {
  const t = Math.max(0, elapsedSeconds);
  const end = countdownSeconds(kind);
  if (t <= end) return PROGRESS_AT_COUNTDOWN_END * (1 - Math.pow(1 - t / end, 1.3));
  const { usual, slow } = SNAP_TIMINGS[kind];
  const creep = 1 - Math.exp(-(t - end) / (slow - usual));
  return PROGRESS_AT_COUNTDOWN_END + (PROGRESS_CEILING - PROGRESS_AT_COUNTDOWN_END) * creep;
}

export type SnapEta =
  | { kind: 'secondsLeft'; seconds: number }
  | { kind: 'fewSecondsLeft' }
  | { kind: 'fewMoreSeconds' }
  | { kind: 'longerThanUsual' };

/**
 * The time left, in steps of 5 seconds like a download, then "a few seconds". When the countdown runs out it says
 * so instead of counting back up. Steps of 5 also keep the number in one grammatical form in every language.
 */
export function snapEtaAt(kind: SnapTimingKind, elapsedSeconds: number): SnapEta {
  const left = countdownSeconds(kind) - elapsedSeconds;
  if (left > 5) return { kind: 'secondsLeft', seconds: Math.ceil(left / 5) * 5 };
  if (left > 0) return { kind: 'fewSecondsLeft' };
  if (elapsedSeconds <= SNAP_TIMINGS[kind].slow) return { kind: 'fewMoreSeconds' };
  return { kind: 'longerThanUsual' };
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The countdown in the person's language. */
export function snapEtaText(eta: SnapEta, t: Translate): string {
  switch (eta.kind) {
    case 'secondsLeft':
      return t('snap.etaSecondsLeft', { count: eta.seconds });
    case 'fewSecondsLeft':
      return t('snap.etaFewSecondsLeft');
    case 'fewMoreSeconds':
      return t('snap.etaFewMoreSeconds');
    case 'longerThanUsual':
      return t('snap.etaLongerThanUsual');
  }
}

/**
 * Where an import says it is (supabase/functions/_shared/extraction/importStream.ts). In this order. `translating` is
 * only for a recipe written in another language than the app's (PIN-252), and is the app's own last step when the
 * server didn't translate it.
 */
export const IMPORT_STAGES = ['reading', 'checking', 'writing', 'finishing', 'translating'] as const;
export type ImportStage = (typeof IMPORT_STAGES)[number];

/** Where the ring is when only the translation is left. The finishing touches stop here when one is coming. */
const TRANSLATING_FROM = 0.9;

/** The part of the ring each stage has, and about how many seconds it takes to fill most of that part. */
const STAGE_RING: Record<ImportStage, { from: number; to: number; seconds: (kind: SnapTimingKind) => number }> = {
  reading: { from: 0, to: 0.2, seconds: () => 3 },
  checking: { from: 0.2, to: 0.35, seconds: () => 2 },
  writing: { from: 0.35, to: 0.85, seconds: (kind) => SNAP_TIMINGS[kind].usual / 2 },
  finishing: { from: 0.85, to: PROGRESS_CEILING, seconds: () => 3 },
  translating: { from: TRANSLATING_FROM, to: PROGRESS_CEILING, seconds: () => SNAP_TIMINGS.translate.usual / 2 },
};

/**
 * The stage an import is in, when it got there and how full the ring was then. `stage` null: nothing heard yet.
 * `translationAt`: when the import said the recipe is being translated as well (PIN-252), in seconds like `at`.
 */
export type StageMark = { stage: ImportStage | null; at: number; from: number; translationAt?: number };

export const NO_STAGE: StageMark = { stage: null, at: 0, from: 0 };

/** Where the ring is heading in the mark's stage. With a translation to come, the finishing touches leave room for it. */
function ringOf(stage: ImportStage, translates: boolean) {
  const ring = STAGE_RING[stage];
  return stage === 'finishing' && translates ? { ...ring, to: TRANSLATING_FROM } : ring;
}

/** How full the ring is. Within a stage it eases towards that stage's end and waits there, however long it takes. */
export function stageProgressAt(kind: SnapTimingKind, mark: StageMark, elapsedSeconds: number): number {
  if (mark.stage === null) return snapProgressAt(kind, elapsedSeconds);
  const { to, seconds } = ringOf(mark.stage, mark.translationAt !== undefined);
  if (mark.from >= to) return mark.from;
  const t = Math.max(0, elapsedSeconds - mark.at);
  return mark.from + (to - mark.from) * (1 - Math.exp(-t / seconds(kind)));
}

/** The import moved on to `stage`: the ring goes to where that stage starts, and never back. */
export function nextStageMark(kind: SnapTimingKind, mark: StageMark, stage: ImportStage, elapsedSeconds: number): StageMark {
  const now = stageProgressAt(kind, mark, elapsedSeconds);
  return {
    ...(mark.translationAt !== undefined ? { translationAt: mark.translationAt } : {}),
    stage,
    at: elapsedSeconds,
    from: Math.min(PROGRESS_CEILING, Math.max(now, STAGE_RING[stage].from)),
  };
}

/**
 * The import said a translation is on its way: the ring carries on from where it is, and the countdown starts again
 * for the translation. The same mark comes back when that was said before.
 */
export function withTranslation(kind: SnapTimingKind, mark: StageMark, elapsedSeconds: number): StageMark {
  if (mark.translationAt !== undefined) return mark;
  return { stage: mark.stage, at: elapsedSeconds, from: stageProgressAt(kind, mark, elapsedSeconds), translationAt: elapsedSeconds };
}

/** Where the ring is heading in this stage, and the seconds that takes, for a ring that animates by itself. */
export function stageTarget(kind: SnapTimingKind, mark: StageMark & { stage: ImportStage }): { to: number; seconds: number } {
  const { to, seconds } = ringOf(mark.stage, mark.translationAt !== undefined);
  return { to, seconds: seconds(kind) };
}

/**
 * The time left on an import that says where it is. The finishing touches are always a few seconds; a translation has
 * its own countdown, from when the import said it was coming.
 */
export function importEtaAt(kind: SnapTimingKind, mark: StageMark, elapsedSeconds: number): SnapEta {
  const lastSteps = mark.stage === 'finishing' || mark.stage === 'translating';
  if (lastSteps && mark.translationAt !== undefined) return snapEtaAt('translate', elapsedSeconds - mark.translationAt);
  if (lastSteps) return { kind: 'fewSecondsLeft' };
  return snapEtaAt(kind, elapsedSeconds);
}

export type ImportStep = { key: string; state: 'done' | 'now' | 'next' };

/**
 * The import as the cook sees it: three steps, ticked off as they are done. Checking that it is a recipe is part of the
 * first one: it is our worry, and saying it sounds like doubt. `null` is before the import said anything. With
 * `translates` there is a fourth, for a recipe written in another language than the app's (PIN-252).
 */
export function importSteps(
  stage: ImportStage | null | undefined,
  url: string | null | undefined,
  pdf = false,
  finished = false,
  translates = false,
): ImportStep[] {
  const reading = pdf
    ? 'snap.stepReadingPdf'
    : !url
      ? 'snap.stepReadingPhoto'
      : detectPlatform(url) === 'web'
        ? 'snap.stepReadingPage'
        : 'snap.stepReadingPost';
  const keys = [reading, 'snap.stepWriting', 'snap.stepFinishing', ...(translates ? ['snap.stepTranslating'] : [])];
  const now = finished
    ? keys.length
    : stage === 'translating'
      ? keys.length - 1
      : stage === 'finishing'
        ? 2
        : stage === 'writing'
          ? 1
          : 0;
  return keys.map((key, index) => ({
    key,
    state: index < now ? 'done' : index === now ? 'now' : 'next',
  }));
}

export type SnapStatusLine = { key: string; from: number };

/** What Pinch says during Guess the recipe, and the progress at which each line starts. A photo has no link. */
export function guessStatusLines(url: string | null | undefined): SnapStatusLine[] {
  const reading = !url
    ? 'snap.statusReadingPhoto'
    : detectPlatform(url) === 'web'
      ? 'snap.statusReadingPage'
      : 'snap.statusReadingVideo';
  return [
    { key: reading, from: 0 },
    { key: 'snap.statusFiguringDish', from: 0.3 },
    { key: 'snap.statusWritingHome', from: 0.62 },
  ];
}

/** The status line for this much progress. Lines go in order and the last one stays; they never loop. */
export function snapStatusKeyAt(lines: SnapStatusLine[], progress: number): string {
  let key = lines[0].key;
  for (const line of lines) if (progress >= line.from) key = line.key;
  return key;
}

/** What Pinch says while a remix works (PIN-204). Same rules as the Snap lines: in order, the last one stays. */
export function remixStatusLines(): SnapStatusLine[] {
  return [
    { key: 'recipe.remixStatusReading', from: 0 },
    { key: 'recipe.remixStatusPlanning', from: 0.12 },
    { key: 'recipe.remixStatusSwapping', from: 0.3 },
    { key: 'recipe.remixStatusChecking', from: 0.72 },
    { key: 'recipe.remixStatusAlmost', from: 0.86 },
  ];
}

/** What Pinch says while it translates a recipe that was just opened. Same rules as the Snap lines. */
export function translateStatusLines(): SnapStatusLine[] {
  return [
    { key: 'recipe.translating', from: 0 },
    { key: 'recipe.translatingIngredients', from: 0.3 },
    { key: 'recipe.translatingSteps', from: 0.55 },
    { key: 'recipe.remixStatusAlmost', from: 0.85 },
  ];
}
