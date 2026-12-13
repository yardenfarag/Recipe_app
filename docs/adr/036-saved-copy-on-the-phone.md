# ADR 036: The phone keeps a copy of the Library

**Status:** Accepted
**Date:** 2026-12-12
**Deciders:** Yarden (product)

## Context

The phone app opened on a spinner and read the Library from the server every time. Without a connection it showed nothing, not even a recipe the cook had opened an hour before (PIN-198). Kitchens, cellars and supermarkets are where the signal is worst.

## Decision

- **TanStack Query, for recipes only.** The Library and the recipe page read through one query client (`src/lib/recipeCache.ts`). The shopping list, plan, pantry, collections and household keep their own hooks; moving them is PIN-40.
- **The copy is a file**, `saved-recipes.json` in the app's documents folder (`savedCopyFile.ts`), not AsyncStorage: on Android AsyncStorage can't read back a value over 2 MB, and a few hundred recipes pass that. A new copy is written beside the old one and then takes its place.
- **What is in it:** the Library in the language the app shows, and opened recipes that aren't in it yet, with their saved translations. Never a guest's recipes (they are on the phone already). A copy older than 30 days isn't shown.
- **The server stays the truth.** The copy shows at once, then a fresh first page replaces it. The whole Library is read again when the last full read is over 24 hours old, so changes made elsewhere arrive.
- **No queue of offline changes.** A change made offline fails and says "Couldn't save. You're offline." Two people share a list and a pantry, and replaying old changes later could undo newer ones.
- **Offline is judged by our own requests** (`network.ts`), not by the phone's signal: wifi without internet counts as offline too. When a request gets no answer, one small check to the server decides.
- **An expired session is not a sign-out.** Without a connection supabase-js can't renew a session and reports nobody signed in. The app reads the saved session itself (`savedSession.ts`) and stays signed in. Until it is renewed, database calls fail instead of going out as a stranger: a stranger gets empty lists, and an empty answer would wipe the copy.
- **Signing out deletes the copy**, and so does starting up with nobody signed in.
- **The web app keeps nothing** (ADR 026): a browser is often shared. It only shows page outlines while it loads.

## Consequences

- Change `buster` in `persistOptions` whenever the shape of `LibraryData` changes. An older copy is then dropped, not misread.
- Code that changes a recipe must tell the copy (`patchSavedRecipe`, `rememberRecipe`, `forgetSavedRecipe`), or the Library shows the old one until the next read. A change that shows before it is saved goes through `recipeChangesFor` or `showRecipeChange` (ADR 037).
- Recipe photos come from `expo-image`, whose own disk cache keeps the ones already seen. A cover never shown on this phone stays a placeholder offline.
- Time to the first recipes is logged once per start as `library.first_shown`, with `ms` and `source` (`saved` or `network`).
