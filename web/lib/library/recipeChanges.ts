import { createRecipeChanges } from "@shared/lib/recipeChanges";

import { patchLibrary, removeFromLibrary } from "@/lib/library/libraryCache";

/** Hearts, names, tags and deletes: shown at once on every screen, put back if saving fails (PIN-199). */
export const recipeChanges = createRecipeChanges({ patch: patchLibrary, remove: removeFromLibrary });
