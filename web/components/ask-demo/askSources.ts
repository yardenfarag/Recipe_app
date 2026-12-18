import { getSnapDraft, PREVIEW_RECIPE_ID } from "@/lib/snap/draft";

/**
 * PIN-65 demo: the sites an Ask Pinch recipe was written from. They are kept beside the draft, not in it, because
 * saving inserts every field of the draft's recipe into `recipes`.
 */
const STORAGE_KEY = "pinch:ask-demo-sources";

/** Called once the Ask recipe is the preview's draft. */
export function rememberAskSources(draftId: string, hosts: string[]): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ draftId, hosts }));
  } catch {
    // Storage blocked: the preview shows the plain Guess label instead.
  }
}

/**
 * The sites, when `recipe` is the preview of the Ask draft. An empty list is still an Ask recipe (the search found
 * no recipe pages); null is every other recipe, including a later Snap or Guess in the same preview.
 */
export function askSources(recipe: { id?: unknown } | null | undefined): string[] | null {
  if (recipe?.id !== PREVIEW_RECIPE_ID) return null;
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null");
    if (!stored || typeof stored !== "object") return null;
    const { draftId, hosts } = stored as { draftId?: unknown; hosts?: unknown };
    if (typeof draftId !== "string" || draftId !== getSnapDraft()?.id || !Array.isArray(hosts)) return null;
    return hosts.filter((host): host is string => typeof host === "string" && host.length > 0);
  } catch {
    return null;
  }
}
