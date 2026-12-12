import { QueryClient, type Query } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient, PersistQueryClientOptions } from '@tanstack/react-query-persist-client';

import { backfillRecipeThumbnails } from '@/lib/backfillRecipeThumbnails';
import { normalizeRecipeFavorite, normalizeRecipes } from '@/lib/recipeFavorites';
import { savedCopyFile } from '@/lib/savedCopyFile';
import { localizeRecipes } from '@shared/lib/localizeRecipes';
import { recipeTextKey } from '@shared/lib/localizedRecipeKey';
import { isNetworkError } from '@shared/lib/networkError';
import { fetchRecipeById, fetchRecipes, fetchRecipesPage } from '@shared/lib/supabase/recipes';
import type { Recipe, RecipeTranslationContent } from '@shared/types/recipe';

/**
 * The phone's copy of the Library (PIN-198): what TanStack Query holds in memory, kept in a file so the app opens on
 * it, with or without a connection. Screens read it through `useRecipes` and the functions below. The server stays
 * the truth: everything here is replaced by what it answers, and changes are only written here once it took them
 * (or, for a heart, put back when it didn't).
 */

/** The Library in one app language, newest first. `recipes` can be just the first pages; `total` says how many there are. */
export type LibraryData = {
  recipes: Recipe[];
  total: number;
  /** When every recipe was last read in one go, or null when only some pages are here. */
  wholeAt: number | null;
};

export const LIBRARY_PAGE = 40;
/** The whole Library is read again when the last time was longer ago than this, so changes made elsewhere arrive. */
const WHOLE_EVERY_MS = 24 * 60 * 60 * 1000;
/** A copy older than this isn't shown any more. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Kept until sign-out: it is the copy to open on.
      gcTime: Infinity,
      staleTime: 0,
      // Offline, a read fails instead of waiting for ever, so the screen can say so; it runs again on reconnect.
      networkMode: 'always',
      refetchOnReconnect: true,
      retry: (count, err) => count < 1 && !isNetworkError(err),
    },
  },
});

export const libraryKey = (userId: string, language: string) => ['recipes', 'library', userId, language] as const;
const recipeKey = (userId: string, id: string) => ['recipes', 'recipe', userId, id] as const;

// --- Keeping the copy in a file ---------------------------------------------------------------------------------

const persister = createAsyncStoragePersister({
  storage: savedCopyFile,
  key: 'saved-recipes',
  throttleTime: 2000,
  serialize: (client: PersistedClient) => JSON.stringify(withoutFailures(client)),
});

/** A read that failed offline must not come back as a failure the next time the app opens. */
function withoutFailures(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.map((query) => ({
        ...query,
        state: { ...query.state, status: 'success', error: null, fetchFailureCount: 0, fetchFailureReason: null },
      })),
    },
  };
}

/** The Library, and opened recipes that aren't in it yet (a new one, or one past the pages read so far). */
function worthSaving(query: Query): boolean {
  if (query.state.data === undefined) return false;
  const [root, kind, userId, id] = query.queryKey as unknown as string[];
  if (root !== 'recipes' || userId === 'guest') return false;
  return kind === 'library' || (kind === 'recipe' && !inLibrary(userId, id));
}

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: KEEP_MS,
  // Change it when the shape of LibraryData changes: an older copy is then dropped, not misread.
  buster: '1',
  dehydrateOptions: { shouldDehydrateQuery: worthSaving, shouldDehydrateMutation: () => false },
};

/** Signing out: nothing of this account stays on the phone. */
export async function forgetSavedRecipes(): Promise<void> {
  edits = [];
  queryClient.clear();
  await persister.removeClient();
}

// --- Reading from the server ------------------------------------------------------------------------------------

/**
 * Puts a fresh first page in front of what is already here. The rest stays while it still lines up (the page reaches
 * into it, and the counts agree); otherwise something was removed or a lot was added, and the rest is read again.
 */
export function withFreshPage(current: LibraryData | undefined, page: Recipe[], total: number, now: number): LibraryData {
  if (page.length >= total) return { recipes: page, total: page.length, wholeAt: now };
  const ids = new Set(page.map((recipe) => recipe.id));
  const older = current?.recipes.filter((recipe) => !ids.has(recipe.id)) ?? [];
  const linesUp = current?.recipes.some((recipe) => ids.has(recipe.id)) && page.length + older.length <= total;
  if (!current || !linesUp) return { recipes: page, total, wholeAt: null };
  const recipes = [...page, ...older];
  return { recipes, total, wholeAt: recipes.length === total ? current.wholeAt : null };
}

async function decorate(recipes: Recipe[], language: string): Promise<Recipe[]> {
  return localizeRecipes(await backfillRecipeThumbnails(normalizeRecipes(recipes)), language);
}

const libraryNow = (userId: string, language: string) => queryClient.getQueryData<LibraryData>(libraryKey(userId, language));

/** The newest recipes, put in front of the saved copy. What a visit to the Library reads. */
export async function readFirstPage(userId: string, language: string): Promise<LibraryData> {
  const since = editCount;
  const { recipes, total } = await fetchRecipesPage(0, LIBRARY_PAGE);
  const page = await decorate(recipes, language);
  return applyEditsSince(since, userId, language, withFreshPage(libraryNow(userId, language), page, total, Date.now()));
}

const wholeReads = new Map<string, Promise<void>>();

/** True when some recipes aren't here, or the last full read was a while ago. */
export function needsWholeRead(data: LibraryData, now = Date.now()): boolean {
  return data.wholeAt == null || now - data.wholeAt > WHOLE_EVERY_MS;
}

/** Reads every recipe, for filters, the plan, the cookbook, and to have them all offline. One read at a time. */
export function readWholeLibrary(userId: string, language: string): Promise<void> {
  const flight = `${userId}:${language}`;
  const running = wholeReads.get(flight);
  if (running) return running;
  const run = (async () => {
    const since = editCount;
    const recipes = await decorate(await fetchRecipes(), language);
    // Signed out, or another language, while it was on its way.
    if (!libraryNow(userId, language)) return;
    queryClient.setQueryData<LibraryData>(
      libraryKey(userId, language),
      applyEditsSince(since, userId, language, { recipes, total: recipes.length, wholeAt: Date.now() }),
    );
  })().finally(() => wholeReads.delete(flight));
  wholeReads.set(flight, run);
  return run;
}

/** Reads the next page onto the end, for scrolling. */
export async function readNextPage(userId: string, language: string): Promise<void> {
  const before = libraryNow(userId, language);
  if (!before || before.recipes.length >= before.total) return;
  const since = editCount;
  const { recipes, total } = await fetchRecipesPage(before.recipes.length, LIBRARY_PAGE);
  const page = await decorate(recipes, language);
  const current = libraryNow(userId, language);
  if (!current) return;
  const seen = new Set(current.recipes.map((recipe) => recipe.id));
  const next = [...current.recipes, ...page.filter((recipe) => !seen.has(recipe.id))];
  queryClient.setQueryData<LibraryData>(
    libraryKey(userId, language),
    applyEditsSince(since, userId, language, { recipes: next, total, wholeAt: next.length >= total ? Date.now() : null }),
  );
}

/** The Library in another language than the one now shown: dropped, so the file holds one copy. */
export function keepOnlyLanguage(userId: string, language: string): void {
  queryClient.removeQueries({
    predicate: ({ queryKey }) =>
      queryKey[0] === 'recipes' && queryKey[1] === 'library' && (queryKey[2] !== userId || queryKey[3] !== language),
  });
}

// --- Changes made on this phone ---------------------------------------------------------------------------------

type Edit = { at: number; userId: string; apply: (data: LibraryData, language: string) => LibraryData };

// Changes are also kept here for a moment, so a read that started before one can't bring the old value back.
let edits: Edit[] = [];
let editCount = 0;

function applyEditsSince(since: number, userId: string, language: string, data: LibraryData): LibraryData {
  return edits
    .filter((edit) => edit.at > since && edit.userId === userId)
    .reduce((next, edit) => edit.apply(next, language), data);
}

function editLibrary(userId: string, apply: Edit['apply']): void {
  editCount += 1;
  edits = [...edits.slice(-49), { at: editCount, userId, apply }];
  for (const [key, data] of queryClient.getQueriesData<LibraryData>({ queryKey: ['recipes', 'library', userId] })) {
    if (data) queryClient.setQueryData<LibraryData>(key, apply(data, key[3] as string));
  }
}

const editRecipe = (id: string, change: (recipe: Recipe) => Recipe) => (data: LibraryData): LibraryData =>
  data.recipes.some((recipe) => recipe.id === id)
    ? { ...data, recipes: data.recipes.map((recipe) => (recipe.id === id ? change(recipe) : recipe)) }
    : data;

/** Changes fields of one recipe wherever it is kept: the heart, the name. */
export function patchSavedRecipe(userId: string, id: string, patch: Partial<Recipe>): void {
  const change = (recipe: Recipe) => normalizeRecipeFavorite({ ...recipe, ...patch });
  editLibrary(userId, editRecipe(id, change));
  queryClient.setQueryData<Recipe>(recipeKey(userId, id), (recipe) => (recipe ? change(recipe) : recipe));
}

/** A deleted recipe. */
export function forgetSavedRecipe(userId: string, id: string): void {
  editLibrary(userId, (data) => {
    const recipes = data.recipes.filter((recipe) => recipe.id !== id);
    return recipes.length === data.recipes.length ? data : { ...data, recipes, total: Math.max(0, data.total - 1) };
  });
  queryClient.removeQueries({ queryKey: recipeKey(userId, id) });
}

function sameText(a: Recipe, b: Recipe): boolean {
  try {
    return recipeTextKey(a) === recipeTextKey(b);
  } catch {
    return false;
  }
}

/** The row as the server has it now, with what only the phone keeps: the translations, while they still match it. */
function withKeptTranslations(kept: Recipe | undefined, row: Recipe): Recipe {
  const next = normalizeRecipeFavorite(row);
  if (!kept || !sameText(kept, row)) return { ...next, display_title: row.title };
  return { ...next, translations: kept.translations, display_title: kept.display_title };
}

/** A recipe as the server just returned it (opened, or saved with a change). */
export function rememberRecipe(userId: string, row: Recipe): void {
  editLibrary(userId, editRecipe(row.id, (kept) => withKeptTranslations(kept, row)));
  queryClient.setQueryData<Recipe>(recipeKey(userId, row.id), (kept) => withKeptTranslations(kept, row));
}

/** A translation the server has for a recipe: kept with it, so it opens in the cook's language offline too. */
export function rememberTranslation(
  userId: string,
  recipe: Recipe,
  language: string,
  content: RecipeTranslationContent,
): void {
  const add = (kept: Recipe): Recipe =>
    sameText(kept, recipe) ? { ...kept, translations: { ...kept.translations, [language]: content } } : kept;
  editLibrary(userId, (data, shownIn) =>
    editRecipe(recipe.id, (kept) => {
      const next = add(kept);
      return shownIn === language && next !== kept ? { ...next, display_title: content.title } : next;
    })(data),
  );
  queryClient.setQueryData<Recipe>(recipeKey(userId, recipe.id), (kept) => add(kept ?? recipe));
}

// --- Opening a recipe from the copy -----------------------------------------------------------------------------

function keptRecipe(userId: string, id: string): Recipe | undefined {
  for (const [, data] of queryClient.getQueriesData<LibraryData>({ queryKey: ['recipes', 'library', userId] })) {
    const found = data?.recipes.find((recipe) => recipe.id === id);
    if (found) return found;
  }
  return undefined;
}

const inLibrary = (userId: string, id: string) => keptRecipe(userId, id) !== undefined;

/** The saved copy of a recipe as its page wants it: the row alone, in its own language. Null when there is none. */
export function savedRecipe(userId: string | null | undefined, id: string | undefined): Recipe | null {
  if (!userId || !id) return null;
  const kept = keptRecipe(userId, id) ?? queryClient.getQueryData<Recipe>(recipeKey(userId, id));
  if (!kept) return null;
  const { translations: _translations, display_title: _displayTitle, ...row } = kept;
  return row;
}

/** The saved translation of this recipe, only while it is a translation of the text being shown. */
export function savedTranslation(
  userId: string | null | undefined,
  id: string | undefined,
  shown: Pick<Recipe, 'title' | 'servings' | 'ingredients' | 'instructions'> | null | undefined,
  language: string,
): RecipeTranslationContent | null {
  if (!userId || !id || !shown) return null;
  for (const kept of [keptRecipe(userId, id), queryClient.getQueryData<Recipe>(recipeKey(userId, id))]) {
    const translation = kept?.translations?.[language];
    if (kept && translation && sameText(kept, shown as Recipe)) return translation;
  }
  return null;
}

/** Reads one recipe and keeps it. Null when it is gone; a failed read throws. */
export async function readRecipe(userId: string | null, id: string): Promise<Recipe | null> {
  const found = await fetchRecipeById(id);
  if (!found) {
    if (userId) forgetSavedRecipe(userId, id);
    return null;
  }
  const [row] = await backfillRecipeThumbnails([found]);
  if (!userId) return row;
  rememberRecipe(userId, row);
  return savedRecipe(userId, id) ?? row;
}

/** After the session was renewed: reads again what failed while it couldn't be. */
export function retryFailedReads(): void {
  void queryClient.refetchQueries({ type: 'active', predicate: (query) => query.state.status === 'error' });
}
