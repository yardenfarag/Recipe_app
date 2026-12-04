import type { RecipeVariantKey } from './recipeVariants';
import { remixTakes, type RemixTake, type TransformRecipeResult } from './supabase/transformRecipe';

/**
 * Remixes in flight, one per recipe (PIN-204). The cook can close the remix sheet while it works: the request keeps
 * going here, and the result waits until the cook opens the sheet again or applies a take. Kept in memory only, like
 * a Snap that is still running; a reload drops it.
 *
 * Plain subscribe/snapshot functions so each app can wrap them in `useSyncExternalStore`.
 */

export type RemixJobRequest = {
  variant: RecipeVariantKey;
  /** What the cook typed, or the "Make it without these" request. */
  instruction?: string;
};

export type RemixJob =
  /** `takes`: the ones ready so far while the rest are written (PIN-206); empty until the first arrives. */
  | { status: 'running'; request: RemixJobRequest; startedAt: number; takes: RemixTake[]; firstTakeAt?: number }
  | {
      status: 'done';
      request: RemixJobRequest;
      startedAt: number;
      takes: RemixTake[];
      result: TransformRecipeResult;
      /** When the first take showed while the rest were written (PIN-206). */
      firstTakeAt?: number;
    }
  | { status: 'failed'; request: RemixJobRequest; startedAt: number; result: TransformRecipeResult };

const jobs = new Map<string, RemixJob>();
const listeners = new Set<() => void>();
/** Bumped on every start so a late answer from a replaced job is dropped. */
let generation = 0;
const generations = new Map<string, number>();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeRemixJobs(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The job for this recipe, or undefined. Stable between changes, as `useSyncExternalStore` needs. */
export function getRemixJob(recipeKey: string): RemixJob | undefined {
  return jobs.get(recipeKey);
}

const running = new Map<string, Promise<RemixJob>>();

/**
 * Starts a remix for this recipe and returns its settled job. A second start while one is running returns the
 * running one's promise instead of sending another request (and using another remix).
 *
 * `run` gets `onTakes` to pass on to transformRecipe (PIN-206): the takes ready so far go onto the running job, so
 * the cook can open and use one while the others are written.
 */
export function startRemixJob(
  recipeKey: string,
  request: RemixJobRequest,
  run: (onTakes: (takes: RemixTake[]) => void) => Promise<TransformRecipeResult>,
  now: () => number = Date.now,
): Promise<RemixJob> {
  const inFlight = running.get(recipeKey);
  if (inFlight) return inFlight;

  const mine = ++generation;
  generations.set(recipeKey, mine);
  const startedAt = now();
  jobs.set(recipeKey, { status: 'running', request, startedAt, takes: [] });
  emit();

  const onTakes = (takes: RemixTake[]) => {
    const current = jobs.get(recipeKey);
    if (generations.get(recipeKey) !== mine || current?.status !== 'running' || takes.length === 0) return;
    jobs.set(recipeKey, { ...current, takes, firstTakeAt: current.firstTakeAt ?? now() });
    emit();
  };

  const settle = (result: TransformRecipeResult): RemixJob => {
    const takes = remixTakes(result);
    const before = jobs.get(recipeKey);
    const firstTakeAt =
      generations.get(recipeKey) === mine && before?.status === 'running' ? before.firstTakeAt : undefined;
    const job: RemixJob =
      result.status === 'ok' && takes.length > 0
        ? { status: 'done', request, startedAt, takes, result, ...(firstTakeAt ? { firstTakeAt } : {}) }
        : { status: 'failed', request, startedAt, result: result.status === 'ok' ? { ...result, status: 'failed' } : result };
    if (generations.get(recipeKey) === mine) {
      jobs.set(recipeKey, job);
      emit();
    }
    return job;
  };

  const promise = run(onTakes)
    .catch((): TransformRecipeResult => ({ status: 'failed' }))
    .then(settle)
    .finally(() => running.delete(recipeKey));
  running.set(recipeKey, promise);
  return promise;
}

/** Whether the job has takes to show: a finished one, or a running one whose first takes are ready (PIN-206). */
export function remixJobHasTakes(job: RemixJob | undefined): boolean {
  return job?.status === 'done' || (job?.status === 'running' && job.takes.length > 0);
}

/** Forgets the job (after applying a take, or when the cook goes back to the list of styles). */
export function clearRemixJob(recipeKey: string): void {
  if (!jobs.has(recipeKey)) return;
  // A running request can't be taken back (the remix is already counted), but its answer is no longer wanted.
  generations.delete(recipeKey);
  running.delete(recipeKey);
  jobs.delete(recipeKey);
  emit();
}

/** The key for a recipe: its id when saved, else its link, else its title. */
export function remixJobKey(recipe: { id?: string | null; original_url?: string | null; title: string }): string {
  return recipe.id || recipe.original_url || `title:${recipe.title}`;
}

/** For tests. */
export function resetRemixJobsForTests(): void {
  jobs.clear();
  running.clear();
  generations.clear();
  listeners.clear();
}
