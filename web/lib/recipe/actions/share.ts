import type { ShareChoice } from "@shared/lib/shareVersion";
import { shareAppInBrowser, type ShareAppResult } from "@shared/lib/shareApp";
import { createRecipeShare } from "@shared/lib/supabase/recipeShare";
import type { Recipe } from "@shared/types/recipe";

import { captureRecipeShared } from "@/lib/analytics";

export type ShareOutcome = ShareAppResult | "failed";

/**
 * Share (PIN-110), as on mobile: a Pinch link to the saved recipe, or the source link if that can't be made. The
 * browser's share sheet opens where there is one (phones, Safari, Edge); otherwise the link alone is copied.
 *
 * `choice` is for the cook's own version (PIN-238). Then the source link is no stand-in: it is the recipe before they
 * changed it.
 */
export async function shareRecipeLink(recipe: Recipe, title: string, choice?: ShareChoice): Promise<ShareOutcome> {
  const created = await createRecipeShare(recipe.id, choice).catch(() => null);
  const url = created?.status === "ok" ? created.url : (!choice && recipe.original_url?.trim()) || null;
  if (!url) return "failed";
  try {
    const outcome = await shareAppInBrowser({ title: title.trim() || "Recipe", message: "", url });
    if (outcome !== "dismissed") captureRecipeShared({ kind: created?.status === "ok" ? "link" : "source", outcome });
    return outcome;
  } catch {
    return "failed";
  }
}

/**
 * Puts the Pinch link to a saved recipe on the clipboard, without the share sheet. The cook's own version is marked as
 * one, without saying what changed: they weren't asked here (ADR 042). False when it couldn't.
 */
export async function copyRecipeLink(recipeId: string): Promise<boolean> {
  const link = createRecipeShare(recipeId).then((created) => {
    if (created.status !== "ok") throw new Error(created.message);
    return created.url;
  });
  try {
    if (typeof ClipboardItem === "function") {
      // Given the promise, Safari still counts this as the tap's own copy after the link was made.
      const text = link.then((url) => new Blob([url], { type: "text/plain" }));
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
    } else {
      await navigator.clipboard.writeText(await link);
    }
    captureRecipeShared({ kind: "link", outcome: "copied" });
    return true;
  } catch {
    // Handled here, so a link that failed after the clipboard did isn't reported as an unhandled error.
    link.catch(() => undefined);
    return false;
  }
}
