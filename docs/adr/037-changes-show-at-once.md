# ADR 037: Changes show at once, the server catches up

**Status:** Accepted
**Date:** 2026-12-13
**Deciders:** Yarden (product)

## Context

A tap on a heart, a list item or a meal waited for the server before the screen changed, in some places and not in others (PIN-199). The places that did not wait kept a copy of the whole list and put it back when saving failed. That copy was often old by then: it undid other changes, and a read that arrived during a save brought the old value back on screen.

## Decision

- **One core, in shared code.** `shared/lib/optimisticStore.ts` keeps two things apart: what the server last said, and the changes it hasn't taken yet. The screen always shows the second laid over the first. A failed change is taken away again and nothing else moves. A read that lands during a save can't undo it on screen.
- **One store per kind of data, used by both apps:** the shopping list (`shoppingListStore.ts`), the pantry (`pantryStore.ts`), collections (`collectionsStore.ts`) and a week of the plan (`mealPlan/planStore.ts`). The apps only bring a hook, the messages and, on the phone, a guest's storage.
- **Recipes stay in each app's own copy** (the phone's is ADR 036, the web's is `libraryCache.ts`). Hearts, names, tags and deletes go through `recipeChanges.ts`, which tells that copy what to show and when it is saved.
- **Changes to the same thing are saved one after another**, in the order they were made. For a heart, a name or tags, only the newest value is sent.
- **A save gets 30 seconds** (filling the plan gets two minutes). iOS sometimes loses an answer, and later saves wait for this one. After that it counts as failed, and the data is read again in case it did arrive (`saveLimit.ts`).
- **New rows get their id on the device** when the table allows it. Pantry items and meals get theirs from the server, so the store keeps track of both until then.
- **Failures undo the change and say so** with an error toast. Text someone typed goes back in its field. On the phone an alert is used instead where a sheet would cover the toast.
- **A dialog or sheet closes on Save.** What can be checked first (an empty or taken name) is still checked while it is open.
- **No queue.** As in ADR 036, a change made offline fails and is put back.
- **On the phone, a change made in a sheet waits for the sheet to go** (`useAfterSheetDismiss`). Redrawing a big screen while an iOS sheet slides away can stall the app (PIN-207).
- **Some things still wait**, because the screen needs the server's answer: planning a week, a swap that takes a Hub recipe, saving a Hub recipe, and adding several recipes' ingredients at once.

## Alternatives

- **TanStack Query's optimistic updates.** They restore a full snapshot on failure, which is the bug above, and the web app doesn't use the library.
- **Moving every hook to TanStack Query first** (PIN-40). It isn't needed for this. The stores can sit under it later.

## Consequences

- A change's `apply` runs again each time fresh data arrives. It must state the result ("checked: true"), not a step ("flip it"), and must not make ids or dates itself.
- A meal swap may show before the saved kitchen profile has been read, picked with the profile the app already has. Only a meal checked against the saved allergies is stored; a wrong guess is replaced within the same save.
- A store made with `perUser()` is shared by every screen and forgotten on sign-out (`forgetPerUser()`).
- A new change to one of these goes in the shared store, not in a screen.
