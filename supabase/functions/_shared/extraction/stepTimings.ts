/**
 * How long each step of one import took, for the `timings` field of its `ai_usage_events` row.
 *
 * The row's `duration_ms` is the whole request. Until Dec 2026 nothing said where that time went (the scrape, the
 * food check, the text call, the video, the thumbnail, the appliance call), so a change to one step showed up only
 * in the totals. Steps that run side by side each record their own time, so the steps add up to more than the total.
 *
 * extract-recipe's steps, in the order they start:
 * - `checks_ms`: everything before the scrape (sign-in, the saved-recipe and Hub lookups, the credit check).
 * - `scrape_ms`: the post or page (ScrapeCreators, YouTube, the page fetch).
 * - `route_ms`, `food_check_ms`: the router (Jev) and the food check, side by side.
 * - `text_ms`: the text call, which starts with the router's answer and overlaps the food check.
 * - `video_download_ms`, `video_ms`: the clip's download (it too starts with the router's answer) and the video call.
 * - `reserve_ms`, `finalize_ms`: the credit.
 * - `read_ms`: how long the answer waited for the ladder (or the photo, PDF or text read) once the credit was reserved.
 * - `thumbnail_ms`: the cover's copy to Storage, alongside the ladder.
 * - `enrich_ms`: appliances and missing estimates, after the ladder.
 * - `translate_ms`: how much longer the answer waited for the recipe in the app's language, once all the rest was
 *   done (PIN-252). The translation itself starts earlier, next to the enrich step; its own row has its full time.
 */

/** Step name (`scrape_ms`, `text_ms`…) to milliseconds. */
export type StepTimings = Record<string, number>;

export type StepTimer = {
  /** Runs `work` and records how long it took, whether it resolved or threw. */
  time<T>(step: string, work: () => Promise<T>): Promise<T>;
  /** Records a time measured elsewhere. Ignores anything that isn't a time. */
  set(step: string, ms: number | null | undefined): void;
  /** Records several times at once (the ladder's own steps). */
  merge(timings: StepTimings | null | undefined): void;
  /** `{ timings }` for a usage row's metadata, or nothing when no step was recorded. */
  metadata(): { timings?: StepTimings };
};

export function createStepTimer(now: () => number = Date.now): StepTimer {
  const timings: StepTimings = {};
  const set = (step: string, ms: number | null | undefined) => {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return;
    // A step that ran twice (the saved-recipe check, before and after the scrape) adds up.
    timings[step] = (timings[step] ?? 0) + Math.round(ms);
  };
  return {
    async time(step, work) {
      const started = now();
      try {
        return await work();
      } finally {
        set(step, now() - started);
      }
    },
    set,
    merge(more) {
      for (const [step, ms] of Object.entries(more ?? {})) set(step, ms);
    },
    metadata() {
      return Object.keys(timings).length > 0 ? { timings: { ...timings } } : {};
    },
  };
}
