import { parseHubQuickFilters, type HubQuickFilter } from "@shared/lib/hubFilters";
import { PET_KEYS, type PetKey } from "@shared/lib/petFoods";
import { isHubPlatform } from "@shared/lib/recipeCardKey";
import { HUB_SORT_OPTIONS, type HubSort } from "@shared/lib/supabase/cookingHub";
import type { HubPlatform } from "@shared/types/recipeCard";

export type HubFilters = {
  search: string;
  tags: string[];
  sort: HubSort;
  platform: HubPlatform | "all";
  /** Ready in 30 minutes, Vegetarian (PIN-226), High protein (PIN-166). */
  quick: HubQuickFilter[];
};

export const DEFAULT_HUB_FILTERS: HubFilters = { search: "", tags: [], sort: "popular", platform: "all", quick: [] };

/** What the address says the Hub should show, so a filtered Hub can be linked, reloaded and come Back to. */
export function hubFiltersFromAddress(params: URLSearchParams): HubFilters {
  const source = params.get("source");
  return {
    search: params.get("q") ?? "",
    sort: HUB_SORT_OPTIONS.find((option) => option.key === params.get("sort"))?.key ?? "popular",
    platform: isHubPlatform(source) ? source : "all",
    quick: parseHubQuickFilters(params.get("quick")),
    // Hub tags are stored as written, so they are kept as they come (unlike the Library's).
    tags: [...new Set(params.getAll("tag").flatMap((tag) => tag.split(",")).map((tag) => tag.trim()).filter(Boolean))],
  };
}

/** The query string for these filters, without the defaults: "" for the plain Hub. */
export function hubAddressQuery(filters: HubFilters): string {
  const next = new URLSearchParams();
  if (filters.search.trim()) next.set("q", filters.search.trim());
  if (filters.platform !== "all") next.set("source", filters.platform);
  if (filters.sort !== "popular") next.set("sort", filters.sort);
  if (filters.quick.length > 0) next.set("quick", filters.quick.join(","));
  if (filters.tags.length > 0) next.set("tag", filters.tags.join(","));
  const query = next.toString();
  return query ? `?${query}` : "";
}

/** How many filters are on, for the number on the Filter button. The search isn't one. */
export function hubFilterCount(filters: Pick<HubFilters, "tags" | "sort" | "platform" | "quick">): number {
  return filters.tags.length + filters.quick.length + (filters.sort !== "popular" ? 1 : 0) + (filters.platform !== "all" ? 1 : 0);
}

/** The treats for dogs and cats (PIN-243): one pet's, or both. */
export const treatsHref = (pet: PetKey | null) => (pet ? `/hub/treats?pet=${pet}` : "/hub/treats");

/** The pet in the treats page's address; null for both, and for anything that isn't a pet. */
export const petFromAddress = (params: Pick<URLSearchParams, "get">): PetKey | null => PET_KEYS.find((pet) => pet === params.get("pet")) ?? null;

const LAST_TREATS_KEY = "pinch:treatsPet";

/** Remembers the pet for this tab, so the way back from a treat returns to the same list. */
export function rememberTreats(pet: PetKey | null) {
  try {
    window.sessionStorage.setItem(LAST_TREATS_KEY, pet ?? "");
  } catch {
    // Storage blocked: the way back opens all the treats.
  }
}

export function lastTreatsHref(): string {
  try {
    return treatsHref(petFromAddress(new URLSearchParams({ pet: window.sessionStorage.getItem(LAST_TREATS_KEY) ?? "" })));
  } catch {
    return treatsHref(null);
  }
}

const LAST_LIST_KEY = "pinch:hubListQuery";

/** Remembers the Hub's filters for this tab, so "Back to Hub" on a Hub recipe returns to the same list. */
export function rememberHubQuery(query: string) {
  try {
    window.sessionStorage.setItem(LAST_LIST_KEY, query);
  } catch {
    // Storage blocked: Back to Hub opens the plain Hub.
  }
}

export function lastHubHref(): string {
  try {
    const query = window.sessionStorage.getItem(LAST_LIST_KEY) ?? "";
    return query.startsWith("?") ? `/hub${query}` : "/hub";
  } catch {
    return "/hub";
  }
}
