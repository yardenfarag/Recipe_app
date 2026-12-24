"use client";

import { useCallback, useEffect, useState } from "react";

import { isLinkGone } from "@shared/lib/supabase/collectionShare";

import { useAuth } from "@/components/AuthProvider";

export type SharedLinkState<T> =
  | { status: "loading" }
  /** The link is wrong, or the collection or the recipe was deleted. */
  | { status: "missing" }
  | { status: "error"; retry: () => void }
  | { status: "ready"; data: T };

/**
 * What is behind a link to a shared collection (PIN-220), read again when someone signs in, for what they already have.
 * `read` must keep its identity while it reads the same thing.
 */
export function useSharedLink<T>(read: () => Promise<T>): SharedLinkState<T> {
  const { user, loading } = useAuth();
  const userId = user?.id ?? "";
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ read: () => Promise<T>; userId: string; attempt: number; data?: T; gone?: boolean } | null>(null);

  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    read().then(
      (data) => !cancelled && setAnswer({ read, userId, attempt, data }),
      (caught: unknown) => !cancelled && setAnswer({ read, userId, attempt, gone: isLinkGone(caught) }),
    );
    return () => {
      cancelled = true;
    };
  }, [read, userId, attempt, loading]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  if (!answer || answer.read !== read || answer.userId !== userId || answer.attempt !== attempt) return { status: "loading" };
  if (answer.data !== undefined) return { status: "ready", data: answer.data };
  return answer.gone ? { status: "missing" } : { status: "error", retry };
}
