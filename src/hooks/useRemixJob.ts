import { useCallback, useSyncExternalStore } from 'react';

import { getRemixJob, subscribeRemixJobs, type RemixJob, type RemixJobRequest } from '@shared/lib/remixJobs';

/**
 * The remix running or waiting for this recipe (PIN-204), kept up to date. The job lives in
 * `shared/lib/remixJobs.ts`, so it outlasts the remix sheet: the cook can close it while the remix works.
 */
export function useRemixJob(recipeKey: string): RemixJob | undefined {
  const snapshot = useCallback(() => getRemixJob(recipeKey), [recipeKey]);
  return useSyncExternalStore(subscribeRemixJobs, snapshot, snapshot);
}

/**
 * Requests that came from "Make it without these" (PIN-105). Applying one keeps the recipe as it was, so Revert still
 * works after leaving the page; a plain remix keeps nothing. The job keeps its request object, so this still holds
 * when the cook applies the take after closing and reopening the sheet.
 */
const kitchenFixRequests = new WeakSet<RemixJobRequest>();

export function markKitchenFixRequest(request: RemixJobRequest): RemixJobRequest {
  kitchenFixRequests.add(request);
  return request;
}

/** The note a request works into the recipe (PIN-237), kept like the mark above. */
const noteRequests = new WeakMap<RemixJobRequest, string>();

export function markNoteRequest(request: RemixJobRequest, note: string): RemixJobRequest {
  noteRequests.set(request, note);
  return request;
}

export function noteOfRequest(request: RemixJobRequest): string | undefined {
  return noteRequests.get(request);
}

export function isKitchenFixRequest(request: RemixJobRequest): boolean {
  return kitchenFixRequests.has(request);
}
