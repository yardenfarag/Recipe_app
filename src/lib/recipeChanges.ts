import { removeGuestRecipe, renameGuestRecipe, setGuestRecipeFavorite, setGuestRecipeTags } from '@/lib/guestRecipes';
import { GUEST_LIBRARY, hideRecipe, showRecipeChange } from '@/lib/recipeCache';
import { perUser } from '@shared/lib/perUser';
import { createRecipeChanges, serverSaves, type RecipeSaves } from '@shared/lib/recipeChanges';

/** Recipes of someone without an account are kept on the phone; the id says which ones. */
const onThisPhone = (id: string) => id.startsWith('guest-');

const saves: RecipeSaves = {
  favorite: (id, favorite) => (onThisPhone(id) ? setGuestRecipeFavorite(id, favorite) : serverSaves.favorite(id, favorite)),
  rename: (id, name, translations) =>
    onThisPhone(id) ? renameGuestRecipe(id, name) : serverSaves.rename(id, name, translations),
  tags: (id, tags) => (onThisPhone(id) ? setGuestRecipeTags(id, tags) : serverSaves.tags(id, tags)),
  // A recipe kept on the phone only has no notes.
  dismissNotes: (id) => (onThisPhone(id) ? Promise.resolve() : serverSaves.dismissNotes(id)),
  remove: (id) => (onThisPhone(id) ? removeGuestRecipe(id) : serverSaves.remove(id)),
};

const changesOf = perUser((userId) =>
  createRecipeChanges(
    { patch: (id, patch) => showRecipeChange(userId, id, patch), remove: (id) => hideRecipe(userId, id) },
    saves,
  ),
);

/** Hearts, names, tags and deletes: shown at once on every screen, put back if saving fails (PIN-199). */
export const recipeChangesFor = (userId: string | null | undefined) => changesOf(userId ?? GUEST_LIBRARY);
