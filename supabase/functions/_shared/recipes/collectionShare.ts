/**
 * Sharing a collection with a link (PIN-220, ADR 048): the owner's copy, what anyone with the link may see, and saving
 * from it. The copies are the same snapshots a single shared recipe uses, so notes, cooked photos and the owner stay out.
 */
import { HttpError } from '../core/httpError.ts';
import { type Db, toJson } from '../core/supabaseAdmin.ts';
import { linkGone } from './collectionShareRequest.ts';
import { generateToken, insertRowFromSnapshot, publicSnapshot, type RecipeSnapshot, snapshotFromRecipe } from './recipeShareSnapshot.ts';
import { publicVersion, shareVersion } from './shareVersion.ts';

/** The most recipes one link holds: the ones added last. */
export const MAX_SHARED_RECIPES = 50;
/** Enough for anyone who has saved collections with the same name before. */
const MAX_NAME_TRIES = 50;

const DUPLICATE = '23505';
const failed = (code: string, message: string) => new HttpError(500, code, message);

type Result = { data: unknown; error: { code?: string } | null };

function check<R extends Result>(what: string, result: R, code: string, message: string): R['data'] {
  if (result.error) {
    console.error(`collection-share ${what} failed:`, result.error);
    throw failed(code, message);
  }
  return result.data;
}

const shareCheck = <R extends Result>(what: string, result: R) => check(what, result, 'share_failed', 'Couldn’t share the collection. Try again.');
const readCheck = <R extends Result>(what: string, result: R) => check(what, result, 'share_unavailable', 'Couldn’t load the collection. Try again.');
const saveCheck = <R extends Result>(what: string, result: R) => check(what, result, 'claim_failed', 'Couldn’t save the recipes. Try again.');

/**
 * Makes the link to one of the caller's collections, or refreshes the copy behind the one it has. `authed` reads the
 * collection and its recipes under row level security, so only the owner can.
 *
 * `count` is how many recipes the link holds, `total` how many the collection has.
 */
export async function shareCollection(admin: Db, authed: Db, userId: string, collectionId: string) {
  const collection = shareCheck(
    'collection',
    await authed.from('collections').select('id, name').eq('id', collectionId).eq('user_id', userId).maybeSingle(),
  );
  if (!collection) throw new HttpError(404, 'collection_not_found', 'This collection doesn’t exist any more.');

  const { data: members, count, error } = await authed
    .from('collection_recipes')
    .select('recipes!inner(*)', { count: 'exact' })
    .eq('collection_id', collectionId)
    .eq('recipes.user_id', userId)
    .order('created_at', { ascending: false })
    .limit(MAX_SHARED_RECIPES);
  shareCheck('recipes', { data: members, error });

  const copies = ((members ?? []) as unknown as { recipes: Record<string, unknown> }[]).flatMap(({ recipes: recipe }) => {
    try {
      const snapshot = snapshotFromRecipe(recipe);
      // Marked as the cook's own version, without saying what changed: they weren't asked (ADR 042).
      const version = shareVersion(recipe, null);
      if (version) snapshot.version = version;
      return [{ recipe_id: recipe.id as string, snapshot: toJson(snapshot) }];
    } catch {
      // A recipe without a title can't be shown.
      return [];
    }
  });
  if (copies.length === 0) throw new HttpError(400, 'collection_empty', 'Add a recipe to the collection first.');

  const token = await linkFor(admin, userId, collection);
  shareCheck(
    'copies',
    await admin
      .from('collection_share_recipes')
      .upsert(copies.map((copy, position) => ({ token, position, ...copy })), { onConflict: 'token,recipe_id' }),
  );
  // What was taken out of the collection since the last time.
  shareCheck(
    'old copies',
    await admin.from('collection_share_recipes').delete().eq('token', token).not('recipe_id', 'in', `(${copies.map((copy) => copy.recipe_id).join(',')})`),
  );
  return { token, count: copies.length, total: Math.max(count ?? 0, copies.length) };
}

/** The collection's one link, with its name as it is now. */
async function linkFor(admin: Db, userId: string, collection: { id: string; name: string }): Promise<string> {
  const update = () =>
    admin
      .from('collection_shares')
      .update({ name: collection.name, updated_at: new Date().toISOString() })
      .eq('collection_id', collection.id)
      .eq('created_by', userId)
      .select('token')
      .maybeSingle();
  const existing = shareCheck('link', await update());
  if (existing) return existing.token;

  const token = generateToken();
  const { error } = await admin
    .from('collection_shares')
    .insert({ token, collection_id: collection.id, created_by: userId, name: collection.name });
  if (!error) return token;
  // Shared twice at the same moment: the other one's link is the link.
  const made = error.code === DUPLICATE ? shareCheck('link', await update()) : null;
  if (made) return made.token;
  console.error('collection-share link failed:', error);
  throw failed('share_failed', 'Couldn’t share the collection. Try again.');
}

type Copy = { id: string; copy_id: string; owned_id: string | null };

async function readLink(admin: Db, token: string) {
  const link = readCheck(
    'link',
    await admin.from('collection_shares').select('token, name, created_by, collection_id').eq('token', token).maybeSingle(),
  );
  if (!link) throw linkGone();
  return link;
}

const copiesFor = async (admin: Db, token: string, userId: string) =>
  (readCheck('copies', await admin.rpc('shared_collection_copies', { p_token: token, p_user_id: userId })) ?? []) as Copy[];

/**
 * The collection for a list: its name and the recipes, without ingredients or steps. For someone signed in, `saved_id`
 * is the recipe in their own Library, and `own` says the collection is theirs.
 */
export async function sharedCollection(admin: Db, token: string, userId: string | null) {
  const link = await readLink(admin, token);
  const [rows, copies] = await Promise.all([
    admin
      .from('collection_share_recipes')
      .select('id, title:snapshot->title, image_url:snapshot->image_url, estimated_time_minutes:snapshot->estimated_time_minutes, treat_for:snapshot->treat_for, source_language:snapshot->source_language')
      .eq('token', token)
      .order('position'),
    userId ? copiesFor(admin, token, userId) : [],
  ]);
  const saved = new Map(copies.map((copy) => [copy.id, copy.owned_id]));
  const own = userId !== null && link.created_by === userId;
  return {
    name: link.name,
    own,
    // Only the owner gets the id of their collection.
    ...(own ? { collection_id: link.collection_id } : {}),
    recipes: ((readCheck('recipes', rows) ?? []) as Record<string, unknown>[]).map((row) => ({
      id: row.id,
      title: row.title,
      image_url: row.image_url ?? undefined,
      estimated_time_minutes: row.estimated_time_minutes ?? undefined,
      treat_for: row.treat_for ?? undefined,
      source_language: row.source_language ?? undefined,
      saved_id: saved.get(row.id as string) ?? undefined,
    })),
  };
}

/** One recipe behind the link, whole. */
export async function sharedCollectionRecipe(admin: Db, token: string, recipeId: string, userId: string | null) {
  const link = await readLink(admin, token);
  const [row, copies] = await Promise.all([
    admin.from('collection_share_recipes').select('snapshot').eq('token', token).eq('id', recipeId).maybeSingle(),
    userId ? copiesFor(admin, token, userId) : [],
  ]);
  const snapshot = readCheck('recipe', row)?.snapshot as unknown as RecipeSnapshot | undefined;
  if (!snapshot) throw linkGone();
  return {
    collection_name: link.name,
    recipe: publicSnapshot(snapshot),
    version: publicVersion(snapshot),
    saved_id: copies.find((copy) => copy.id === recipeId)?.owned_id ?? undefined,
  };
}

/**
 * Copies one recipe, or all of them, to the caller's Library. A recipe they already have stays as it is. Saving all also
 * puts them in a collection with the same name: the one an earlier save from this link made, or a new one.
 *
 * Safe to call again after a failure half way: each copy has a fixed id, so nothing is saved twice.
 */
export async function saveSharedCollection(admin: Db, token: string, userId: string, recipeId: string | null) {
  const link = await readLink(admin, token);
  const wanted = (copies: Copy[]) => (recipeId ? copies.filter((copy) => copy.id === recipeId) : copies);

  let added = 0;
  let mine = wanted(await copiesFor(admin, token, userId));
  if (mine.length === 0) throw linkGone();
  for (let attempt = 0; mine.some((copy) => !copy.owned_id); attempt++) {
    const missing = new Map(mine.flatMap((copy) => (copy.owned_id ? [] : [[copy.id, copy.copy_id] as const])));
    const rows = saveCheck(
      'snapshots',
      await admin.from('collection_share_recipes').select('id, snapshot').eq('token', token).in('id', [...missing.keys()]),
    ) ?? [];
    const { error } = await admin
      .from('recipes')
      .insert(rows.map((row) => ({ ...insertRowFromSnapshot(userId, row.snapshot as unknown as RecipeSnapshot), id: missing.get(row.id) })));
    if (!error) added = rows.length;
    // Saved at the same moment on another device: look again at what they have.
    else if (error.code !== DUPLICATE || attempt > 0) saveCheck('insert', { data: null, error });
    mine = wanted(await copiesFor(admin, token, userId));
    if (!error) break;
  }
  const recipeIds = mine.flatMap((copy) => copy.owned_id ?? []);

  // The owner opening their own link has nothing to save, and it doesn't count.
  if (link.created_by === userId) return { recipe_ids: recipeIds, added, collection_id: recipeId ? null : link.collection_id };

  const prior = saveCheck(
    'earlier save',
    await admin.from('collection_share_saves').select('collection_id, recipes_added').eq('token', token).eq('saved_by', userId).maybeSingle(),
  );
  const collectionId = recipeId ? null : prior?.collection_id ?? (await newCollection(admin, userId, link.name));
  saveCheck(
    'record',
    await admin.from('collection_share_saves').upsert(
      {
        token,
        saved_by: userId,
        recipes_added: (prior?.recipes_added ?? 0) + added,
        ...(collectionId ? { collection_id: collectionId } : {}),
      },
      { onConflict: 'token,saved_by' },
    ),
  );
  if (collectionId) {
    saveCheck(
      'collection recipes',
      await admin.from('collection_recipes').upsert(
        recipeIds.map((recipe_id) => ({ collection_id: collectionId, recipe_id })),
        { onConflict: 'collection_id,recipe_id', ignoreDuplicates: true },
      ),
    );
  }
  return { recipe_ids: recipeIds, added, collection_id: collectionId };
}

/** The name, or "name (2)" when they already have a collection called that: theirs is never mixed with the shared one. */
export function freeName(name: string, taken: string[]): string {
  const key = (value: string) => value.trim().toLowerCase();
  const used = new Set(taken.map(key));
  const wanted = name.trim();
  if (!used.has(key(wanted))) return wanted;
  let number = 2;
  while (used.has(key(`${wanted} (${number})`))) number++;
  return `${wanted} (${number})`;
}

async function newCollection(admin: Db, userId: string, name: string): Promise<string> {
  const rows = saveCheck('collection names', await admin.from('collections').select('name').eq('user_id', userId)) ?? [];
  const taken = rows.map((row) => row.name);
  for (let attempt = 0; attempt < MAX_NAME_TRIES; attempt++) {
    const free = freeName(name, taken);
    const { data, error } = await admin.from('collections').insert({ user_id: userId, name: free }).select('id').single();
    if (data) return data.id;
    if (error?.code !== DUPLICATE) saveCheck('collection', { data: null, error: error ?? {} });
    // Taken since we looked.
    taken.push(free);
  }
  throw failed('claim_failed', 'Couldn’t save the recipes. Try again.');
}
