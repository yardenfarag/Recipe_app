"use client";

import { createContext, useContext } from "react";

import type { RecipeLanguageCode } from "@shared/lib/recipeLanguages";
import type { RecipeVariantKey } from "@shared/lib/recipeVariants";
import type { RecipeCollection } from "@shared/types/collection";
import type { RecalcField } from "@shared/types/recipe";

import type { RecipeDisplay } from "@/components/recipe/types";
import type { SwapTarget } from "@/lib/recipe/actions/swap";
import type { CookPhoto } from "@/lib/recipe/actions/useCookPhoto";

/** The dialogs the recipe page opens. Only one is open at a time. */
export type RecipeDialog =
  | { kind: "swap"; target: SwapTarget }
  | { kind: "remix" }
  /** "Make it without these": the remix sheet, starting at once with the reader's allergies and dislikes. */
  | { kind: "fix" }
  /** "Make it mine": the same sheet, starting at once with the cook's whole kitchen profile. */
  | { kind: "mine" }
  /** The same sheet again, starting at once with what the cook's note asks for (PIN-237). */
  | { kind: "fromNote"; note: string; instruction: string }
  | { kind: "translate" }
  | { kind: "tags" }
  | { kind: "collection" }
  /** Add to the shopping list, at the servings on screen. `have`: the ingredients (by position) the cook ticked as already at home. */
  | { kind: "list"; servings: number; have?: number[] }
  /** `afterCook`: opened by "I cooked this", so it offers to add a photo too (PIN-193). */
  | { kind: "note"; afterCook?: boolean }
  | { kind: "repair" }
  /** The celebration of the account's very first cook (PIN-193). */
  | { kind: "firstCook" }
  /** Put the recipe on a day and meal of the plan (PIN-77). */
  | { kind: "plan" }
  /** Before sharing your own version: what the link will say about it (PIN-238). */
  | { kind: "share" };

/** What "Revert to original" would undo: a remix made on this visit, or a saved kitchen adaptation. */
export type Adaptation = { kind: "remix"; variant: RecipeVariantKey; summary: string } | { kind: "kitchen"; summary: string | null };

export type RecipeActions = {
  display: RecipeDisplay;
  /** Fields Pinch is recalculating after a hand edit, shown as "Updating…" (ADR 018). */
  updatingFields: readonly RecalcField[];
  collections: RecipeCollection[];
  adaptation: Adaptation | null;
  /** Saved from the Hub a moment ago and being made theirs (PIN-233): `checking` whether it has to be, or `working` on it. */
  fitting: "checking" | "working" | null;
  /** Made theirs on this visit: the page shows what became what, one swap after another. */
  madeMine: boolean;
  canRevert: boolean;
  /** A partial import with a source to look at again (ADR 019). */
  canRepair: boolean;
  /** The recipe has something from the reader's allergies or dislikes, so "Make it without these" applies. */
  canFix: boolean;
  /**
   * What the cook has told Pinch about their kitchen: any allergies or dislikes, and whether "My appliances" is set
   * up. When there is nothing to fix, the kitchen-fix tile says which of these it checked.
   */
  kitchenSetUp: { avoid: boolean; appliances: boolean };
  /** The app's language, when the recipe is in another one and no translation is showing. */
  translateOffer: RecipeLanguageCode | null;
  /** Actions that are running without a dialog. */
  busy: { share: boolean; revert: boolean; translate: boolean; repair: boolean };
  open: (dialog: RecipeDialog) => void;
  share: () => void;
  /** `from`: the button on the recipe (default) or the one at the end of cook mode, for the `recipe_cooked` event. */
  markCooked: (from?: "recipe" | "cook_mode") => void;
  /** The cook's own photo of the dish (PIN-193). */
  cookPhoto: CookPhoto;
  revert: () => void;
  /** "Got it" on the notes about what looks wrong (PIN-231). */
  dismissNotes: () => void;
  showOriginalLanguage: () => void;
  /** Translates into the app's language straight from the notice. */
  translateToAppLanguage: () => void;
};

export const RecipeActionsContext = createContext<RecipeActions | null>(null);

/**
 * The saved recipe's actions, or null where the recipe can't be changed (a Hub recipe, a Snap preview, a shared
 * recipe). Components show their actions only when this is set. Provided by `RecipeActionsProvider`.
 */
export function useRecipeActions(): RecipeActions | null {
  return useContext(RecipeActionsContext);
}

/** True while Pinch recalculates this field after a hand edit. */
export function isUpdating(actions: RecipeActions | null, field: RecalcField): boolean {
  return actions?.updatingFields.includes(field) ?? false;
}
