/**
 * The shopping list's data. The list belongs to the household (ADR 034): every member reads and changes the same
 * rows under RLS, and `user_id` on a row is who added it ("Added by"). The database fills in the household on
 * insert, so callers still only pass their own user id.
 */
import { isUuid, newId } from '../newId';
import { supabase } from './client';
import type { ShoppingListItem } from '../../types/shoppingList';

type ShoppingListRow = {
  id: string;
  /** Who added the line; null once their account is gone. */
  user_id?: string | null;
  name: string;
  quantity: number | string | null;
  unit: string | null;
  checked: boolean;
  source_recipe_ids: string[] | null;
  line_group?: string | null;
  created_at: string;
  updated_at: string;
};

function rowToItem(row: ShoppingListRow): ShoppingListItem {
  const quantity =
    row.quantity === null || row.quantity === undefined
      ? null
      : typeof row.quantity === 'number'
        ? row.quantity
        : Number(row.quantity);

  return {
    id: row.id,
    name: row.name,
    quantity: quantity !== null && Number.isFinite(quantity) ? quantity : null,
    unit: row.unit,
    checked: row.checked === true,
    sourceRecipeIds:
      row.source_recipe_ids && row.source_recipe_ids.length > 0
        ? row.source_recipe_ids
        : undefined,
    ...(row.line_group ? { lineGroup: row.line_group } : {}),
    ...(row.user_id ? { addedBy: row.user_id } : {}),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function itemToRow(item: ShoppingListItem, userId: string) {
  return {
    user_id: userId,
    name: item.name,
    quantity: item.quantity,
    unit: item.unit,
    checked: item.checked,
    source_recipe_ids: item.sourceRecipeIds ?? null,
    updated_at: item.updated_at,
  };
}

export async function fetchShoppingList(): Promise<ShoppingListItem[]> {
  const { data, error } = await supabase
    .from('shopping_list_items')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) throw error;
  return ((data as ShoppingListRow[] | null) ?? []).map(rowToItem);
}

/**
 * Adds lines as `userId` (always the signed-in user: RLS refuses anyone else), all of them or none. A line keeps the
 * id the app gave it, so it can be ticked or removed before this answers (PIN-199). Returned in the order given.
 */
export async function insertShoppingListItems(userId: string, items: ShoppingListItem[]): Promise<ShoppingListItem[]> {
  if (items.length === 0) return [];
  // The same columns in every row, and this one only when it says something.
  const grouped = items.some((item) => item.lineGroup);
  const { data, error } = await supabase
    .from('shopping_list_items')
    .insert(
      items.map((item) => ({
        ...itemToRow(item, userId),
        ...(grouped ? { line_group: item.lineGroup ?? null } : {}),
        id: isUuid(item.id) ? item.id : newId(),
        created_at: item.created_at,
      })),
    )
    .select('*');

  if (error) throw error;
  return ((data as ShoppingListRow[] | null) ?? []).map(rowToItem);
}

export type ShoppingListFields = Partial<Pick<ShoppingListItem, 'name' | 'quantity' | 'unit' | 'checked'>> & {
  /** Null: back to what the app decides (ADR 057). */
  lineGroup?: string | null;
};

/**
 * Saves the same fields on every row of a line, in one request, so a line changes whole or not at all. Only the fields
 * that changed are sent, so ticking can't write over a name someone else in the household just corrected, and never
 * updated_at: the database stamps its own time, so a phone whose clock is off can't make the edit look stale (ADR
 * 034). Returns the rows that are still there (another member may have removed some).
 */
export async function updateShoppingListFields(ids: string[], { lineGroup, ...fields }: ShoppingListFields): Promise<ShoppingListItem[]> {
  const { data, error } = await supabase
    .from('shopping_list_items')
    .update({ ...fields, ...(lineGroup !== undefined ? { line_group: lineGroup } : {}) })
    .in('id', ids)
    .select('*');

  if (error) throw error;
  return ((data as ShoppingListRow[] | null) ?? []).map(rowToItem);
}

export async function deleteShoppingListItems(ids: string[]): Promise<void> {
  const { error } = await supabase.from('shopping_list_items').delete().in('id', ids);
  if (error) throw error;
}

export async function deleteCheckedShoppingListItems(): Promise<void> {
  const { error } = await supabase
    .from('shopping_list_items')
    .delete()
    .eq('checked', true);
  if (error) throw error;
}

/** Empties the household's list (every member's lines: RLS keeps it to my household). */
export async function clearShoppingList(): Promise<void> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error('Not signed in.');

  // A delete needs a filter; this one matches every row RLS lets me see.
  const { error } = await supabase
    .from('shopping_list_items')
    .delete()
    .not('id', 'is', null);
  if (error) throw error;
}
