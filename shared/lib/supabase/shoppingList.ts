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
  const { data, error } = await supabase
    .from('shopping_list_items')
    .insert(
      items.map((item) => ({
        ...itemToRow(item, userId),
        id: isUuid(item.id) ? item.id : newId(),
        created_at: item.created_at,
      })),
    )
    .select('*');

  if (error) throw error;
  return ((data as ShoppingListRow[] | null) ?? []).map(rowToItem);
}

/**
 * Saves an edit. Never sends user_id (who added the line stays as it was), and never sends updated_at: the database
 * stamps its own time, so a phone whose clock is off can't make the edit look stale on a shared list (ADR 034).
 */
export async function updateShoppingListItem(
  item: ShoppingListItem,
): Promise<ShoppingListItem> {
  const { data, error } = await supabase
    .from('shopping_list_items')
    .update({
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      checked: item.checked,
      source_recipe_ids: item.sourceRecipeIds ?? null,
    })
    .eq('id', item.id)
    .select('*')
    .single();

  if (error) throw error;
  return rowToItem(data as ShoppingListRow);
}

export type ShoppingListFields = Partial<Pick<ShoppingListItem, 'name' | 'quantity' | 'unit' | 'checked'>>;

/**
 * Saves only the fields that changed, so ticking a line can't write over a name someone else in the household just
 * corrected. Null when the line is gone (another member removed it).
 */
export async function updateShoppingListFields(id: string, fields: ShoppingListFields): Promise<ShoppingListItem | null> {
  const { data, error } = await supabase
    .from('shopping_list_items')
    .update(fields)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error) throw error;
  return data ? rowToItem(data as ShoppingListRow) : null;
}

export async function deleteShoppingListItem(id: string): Promise<void> {
  const { error } = await supabase.from('shopping_list_items').delete().eq('id', id);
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

/** True when the merge changed what a line says (not just carried it over). */
function lineChanged(before: ShoppingListItem, after: ShoppingListItem): boolean {
  return (
    before.name !== after.name ||
    before.quantity !== after.quantity ||
    before.unit !== after.unit ||
    before.checked !== after.checked ||
    (before.sourceRecipeIds ?? []).join('\u0000') !== (after.sourceRecipeIds ?? []).join('\u0000')
  );
}

/** PostgREST's answer to `.single()` when the row isn't there (another member deleted it). */
function isGone(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === 'PGRST116';
}

/**
 * Persist a merged list after local merge: update the rows the merge changed, insert the new ones in one request,
 * delete removed rows. Lines the merge only carried over are not written, so a tick another member made meanwhile
 * stays. A changed line someone deleted meanwhile is added again (it holds what was just added).
 */
export async function syncMergedShoppingList(
  userId: string,
  previous: ShoppingListItem[],
  next: ShoppingListItem[],
): Promise<ShoppingListItem[]> {
  const prevById = new Map(previous.map((item) => [item.id, item]));
  const nextIds = new Set(next.map((item) => item.id));

  for (const prev of previous) {
    if (!nextIds.has(prev.id)) {
      await deleteShoppingListItem(prev.id);
    }
  }

  const saved = new Map<string, ShoppingListItem>();
  const toInsert: ShoppingListItem[] = [];
  for (const item of next) {
    const before = prevById.get(item.id);
    if (!before) {
      toInsert.push(item);
    } else if (!lineChanged(before, item)) {
      saved.set(item.id, before);
    } else {
      try {
        saved.set(item.id, await updateShoppingListItem(item));
      } catch (error) {
        if (!isGone(error)) throw error;
        toInsert.push(item);
      }
    }
  }
  const inserted = await insertShoppingListItems(userId, toInsert);
  toInsert.forEach((item, index) => saved.set(item.id, inserted[index]));
  return next.map((item) => saved.get(item.id) ?? item);
}
