/** A single grocery line on the user's shopping list. */
export interface ShoppingListItem {
  id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  checked: boolean;
  /** Recipe ids that contributed to this line (provenance only; not used for merge). */
  sourceRecipeIds?: string[];
  /**
   * The cook's own choice of line (ADR 057). Missing: the app decides. 'separate': always a line of its own.
   * Otherwise: rows with the same value share a line. See shared/lib/shopping/lines.ts.
   */
  lineGroup?: string;
  /**
   * Who added the line (their user id), for "Added by" on a shared household list (ADR 034). Missing for guest
   * lists and for lines whose author has deleted their account. See memberWhoAdded in shared/lib/household.ts.
   */
  addedBy?: string;
  created_at: string;
  updated_at: string;
}

/** Payload when adding ingredients from a recipe or the manual composer. */
export interface ShoppingListIncomingItem {
  name: string;
  quantity: number | null;
  unit: string | null;
  sourceRecipeId?: string;
  /** Instead of the one above, when it is for several recipes (an event's list). */
  sourceRecipeIds?: string[];
}
