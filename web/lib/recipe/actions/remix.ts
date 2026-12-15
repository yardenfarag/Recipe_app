import { fitInstruction } from "@shared/lib/avoidList";
import { RECIPE_REMIX_LIMIT } from "@shared/lib/quotas";
import type { RecipeVariantKey } from "@shared/lib/recipeVariants";
import { getRemixJob, remixJobKey, startRemixJob, type RemixJob } from "@shared/lib/remixJobs";
import {
  REMIX_TAKES,
  transformRecipe,
  type RemixTake,
  type TransformedRecipePayload,
  type TransformRecipeResult,
} from "@shared/lib/supabase/transformRecipe";

import type { RecipeDisplay } from "@/components/recipe/types";
import { logTap } from "@/lib/activity/activityLog";

export type RemixRequest =
  /** A style from the list, or the reader's own words, with their allergies added (as on mobile). */
  | { kind: "remix"; variant: RecipeVariantKey; instruction?: string }
  /** "Make it without these", "Make it mine" and a note's update: a complete request, sent as it is. `note`: that note. */
  | { kind: PresetKind; instruction: string; note?: string };

/**
 * A request that starts by itself: without what the cook avoids, fitted to their whole kitchen profile, or doing what
 * their note says (PIN-237).
 */
export type PresetKind = "fix" | "mine" | "note";

/**
 * Why a remix failed. `limit`: the recipe's free remixes are used up. `unrelated`: the request isn't about this
 * recipe. `timeout`: no answer in time (PIN-204), worth trying again.
 */
export type RemixFailure = "limit" | "unrelated" | "no_credits" | "timeout" | "other";

/**
 * Remix, "Make it mine" and "Make it without these" (PIN-105) call `transform-recipe` exactly as the mobile remix sheet does, so they
 * count against the same per-recipe limit (RECIPE_REMIX_LIMIT) and cost the same: nothing. A remix asks for a few
 * takes (PIN-204); the other two ask for one, since they have one right answer.
 */
export async function requestRemix(
  display: RecipeDisplay,
  request: RemixRequest,
  allergies: string | null,
  onTakes?: (takes: RemixTake[]) => void,
): Promise<TransformRecipeResult> {
  const { recipe } = display;
  const instruction =
    request.kind !== "remix" ? request.instruction : (fitInstruction([request.instruction?.trim() || null, allergies]) ?? undefined);
  const variant = request.kind !== "remix" ? "custom" : request.variant;
  return transformRecipe(
    variant,
    {
      title: display.title,
      servings: recipe.servings,
      ingredients: display.ingredients,
      instructions: display.instructions,
      calories: recipe.calories,
      id: recipe.id,
      original_url: recipe.original_url,
    },
    instruction,
    // A remix's takes show as they are ready (PIN-206).
    request.kind !== "remix" ? { takes: 1 } : { takes: REMIX_TAKES, onTakes },
  );
}

/** Where this recipe's remix is kept while it works (shared/lib/remixJobs.ts). */
export function remixKey(display: RecipeDisplay): string {
  return remixJobKey({ id: display.recipe.id, original_url: display.recipe.original_url, title: display.title });
}

/**
 * Whether each recipe's job is a remix, "Make it without these" or "Make it mine", which are saved differently. Kept beside the job
 * store, in memory like it, so a job the cook left and came back to is still applied the right way.
 */
const kinds = new Map<string, RemixRequest["kind"]>();
/** The note behind each recipe's job, when it came from one. */
const notes = new Map<string, string>();

/**
 * Starts this recipe's remix as a job the cook can leave (PIN-204), or returns the one already running. The job
 * keeps the cook's own words, not the allergies added to them, so "Try again" sends the same request.
 */
export function startRemix(display: RecipeDisplay, request: RemixRequest, allergies: string | null): Promise<RemixJob> {
  const key = remixKey(display);
  const joining = getRemixJob(key)?.status === "running";
  if (!joining) {
    kinds.set(key, request.kind);
    if (request.kind !== "remix" && request.note) notes.set(key, request.note);
    else notes.delete(key);
  }
  const variant = request.kind !== "remix" ? "custom" : request.variant;
  const words = request.instruction?.trim() || undefined;
  const job = startRemixJob(key, { variant, instruction: words }, (onTakes) => requestRemix(display, request, allergies, onTakes));
  // How each remix ended and how long it took, for the "spins forever" reports (PIN-204). Once per request.
  if (!joining) void job.then((settled) => logRemixAnswer(settled, request.kind !== "remix"));
  return job;
}

/** The `recipe.remix.answer` event, as the mobile app sends it. */
export function logRemixAnswer(settled: RemixJob, fix: boolean, now: () => number = Date.now): void {
  logTap("recipe.remix.answer", {
    ms: now() - settled.startedAt,
    // PIN-206: when the first take showed, for a remix that streamed its takes.
    ...(settled.status === "done" && settled.firstTakeAt ? { first_take_ms: settled.firstTakeAt - settled.startedAt } : {}),
    status: settled.status,
    code: settled.status === "failed" ? (settled.result.code ?? "none") : "none",
    takes: settled.status === "done" ? settled.takes.length : 0,
    fix,
  });
}

/** What the job kept under `key` is: a remix, "Make it without these" or "Make it mine". */
export function remixKind(key: string): RemixRequest["kind"] {
  return kinds.get(key) ?? "remix";
}

/** The note the job kept under `key` works into the recipe, if it came from one. */
export function remixNote(key: string): string | undefined {
  return notes.get(key);
}

/** The request that made a job, for "Try again". */
export function remixRequestOf(job: RemixJob, kind: RemixRequest["kind"], note?: string): RemixRequest {
  if (kind !== "remix") return { kind, instruction: job.request.instruction ?? "", ...(note ? { note } : {}) };
  return job.request.instruction
    ? { kind: "remix", variant: job.request.variant, instruction: job.request.instruction }
    : { kind: "remix", variant: job.request.variant };
}

/** Why a remix failed, from the server's answer, and the credits it needed when that was the reason. */
export function remixFailureOf(result: TransformRecipeResult): { reason: RemixFailure; needed?: number } {
  const code = result.code;
  if (code === "recipe_limit" || code === "daily_limit") return { reason: "limit" };
  if (code === "instruction_unrelated") return { reason: "unrelated" };
  if (code === "insufficient_credits") return { reason: "no_credits", needed: result.tokens_required };
  if (code === "client_timeout") return { reason: "timeout" };
  return { reason: "other" };
}

/** The i18n key and values for a failed remix. */
export function remixFailureMessage(reason: RemixFailure): [string, Record<string, unknown>?] {
  if (reason === "limit") return ["recipe.remixRecipeLimit", { limit: RECIPE_REMIX_LIMIT }];
  if (reason === "unrelated") return ["recipe.remixUnrelated"];
  if (reason === "timeout") return ["recipe.remixTimedOut"];
  return ["recipe.remixFailed"];
}

/** What a take saves: its recipe, with the take's own summary of what changed when it has one. */
export function takePayload(take: RemixTake): TransformedRecipePayload {
  return { ...take.recipe, summary: take.summary.trim() || take.recipe.summary };
}
