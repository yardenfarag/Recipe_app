"use client";

import { suggestCookName } from "@shared/lib/cookbook/cookbookDocument";

import { useAuth } from "@/components/AuthProvider";
import { useHousehold } from "@/lib/household/HouseholdProvider";

/** The name Pinch already has for the cook, to suggest for the cover. Empty until it is known, and without one. */
export function useSuggestedCookName(): string {
  const { user } = useAuth();
  const { household, loading } = useHousehold();
  // Waits for the household, so the name doesn't change under the reader.
  if (!user || loading) return "";
  const meta = (user.user_metadata ?? {}) as { full_name?: unknown; name?: unknown };
  return suggestCookName({
    householdName: household?.members.find((member) => member.isMe)?.displayName,
    accountName: meta.full_name ?? meta.name,
  });
}
