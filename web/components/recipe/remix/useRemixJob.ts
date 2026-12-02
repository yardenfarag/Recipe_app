"use client";

import { useSyncExternalStore } from "react";

import { getRemixJob, subscribeRemixJobs, type RemixJob } from "@shared/lib/remixJobs";

/** This recipe's remix while it works and once it is done (shared/lib/remixJobs.ts), or undefined. */
export function useRemixJob(key: string): RemixJob | undefined {
  return useSyncExternalStore(
    subscribeRemixJobs,
    () => getRemixJob(key),
    () => undefined,
  );
}
