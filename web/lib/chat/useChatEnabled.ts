"use client";

import { useEffect, useState } from "react";

import { fetchChatEnabled } from "@shared/lib/recipeChat/api";

import { useAuth } from "@/components/AuthProvider";
import { getSupabase } from "@/lib/supabase";

/** One read per account (or guest) per page load. */
const answers = new Map<string, Promise<boolean>>();

function readEnabled(who: string): Promise<boolean> {
  let answer = answers.get(who);
  if (!answer) {
    getSupabase();
    answer = fetchChatEnabled();
    answers.set(who, answer);
    // "No" can be a failed read: ask again on the next page.
    void answer.then((enabled) => {
      if (!enabled) answers.delete(who);
    });
  }
  return answer;
}

/** For tests: forget what was read. */
export function forgetChatEnabled(): void {
  answers.clear();
}

/**
 * Whether this visitor sees Pinchat (PIN-245): the launch switch, read from the server. False while it loads, so the
 * button never flashes for someone who doesn't have it. The server checks again on every question.
 */
export function useChatEnabled(wanted = true): boolean {
  const { user, loading } = useAuth();
  const who = loading ? null : (user?.id ?? "guest");
  const [known, setKnown] = useState<{ who: string; enabled: boolean } | null>(null);

  useEffect(() => {
    if (!who || !wanted) return;
    let cancelled = false;
    void readEnabled(who).then((enabled) => {
      if (!cancelled) setKnown({ who, enabled });
    });
    return () => {
      cancelled = true;
    };
  }, [who, wanted]);

  return wanted && known != null && known.who === who && known.enabled;
}
