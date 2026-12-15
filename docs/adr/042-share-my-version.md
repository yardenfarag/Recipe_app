# ADR 042: Sharing your own version: what a link says about the cook

**Status:** Accepted
**Date:** 2026-12-15
**Deciders:** Yarden (product; the name is off by default)

## Context

A cook changes a recipe ("Your version", ADR 039) and shares it. The link showed the changed recipe and said nothing about it, so a friend who knew the original could think Pinch got it wrong. Anyone with the link can read the page, and why something was swapped can be an allergy, a diet or a dislike.

## Decision

- **A link to your own version says so and lists the swaps** ("coconut milk instead of cream", "no mushrooms"). When the changes can't be listed (edited steps, a remix, an original in another language), it only says that the recipe was changed.
- **It says what changed, never why.** `pairIngredients` (`shared/lib/ingredientSwaps.ts`) pairs the ingredients without reasons; `madeYours.ts` adds the reason on the cook's own page only. The summary, the kept original (and the copy of the note it can hold, `from_note`), the diets and the note stay out of the link.
- **The server works out the swaps** from the saved recipe (`_shared/recipes/shareVersion.ts`). The app sends only two choices: list the swaps or not, and a name or none. So nobody can put made-up text on a public page, apart from the name.
- **Sharing your own version has one step first.** It shows exactly what the link will say, with a switch for the list (on) and one for the first name (off). Any other recipe is shared with one tap, as before.
- **The name is untrusted text.** `cleanShareName` keeps letters, spaces, apostrophes and hyphens, 30 at most, so it can't hold a link, a handle or a number. It is cleaned in the app, when stored, when answered and when drawn. The phrase is built around it ("Dana’s version", "Автор версии: Dana"), so no language has to inflect it. It is in the page title and the chat preview, because the cook asked for it; the swaps are not.
- **The choice is kept with the link** (`snapshot.version`, no new column). Sharing again keeps the same link, opens the step with the last choice, and works the swaps out again. If the recipe is back to the original, all of it goes.
- **`version` is an optional field beside `recipe`.** Older apps don't send or read it. A share from an older app marks the version but lists nothing, since that app couldn't show the cook the list first. A link that already has a choice keeps it.
- **A friend's copy is the friend's.** The claim leaves `version` out, so no name, swap or "Your version" mark comes with it. Event menus use the same copy of a recipe and say nothing about the host's version.
- **"Make it yours" replaces "Save to my Library"** on the shared page, in both apps. It saves the recipe, after sign-up if needed, and opens it with `?fromShare=1`: a cook with a diet is offered "Make it mine" at once instead of after the diet check, and a cook Pinch knows nothing about gets the invite to set up their kitchen.

## Alternatives

- **The app sends the swaps.** Rejected: any text could be put on a page under our domain.
- **Adapting the friend's copy by itself.** Rejected: changing ingredients needs a yes (ADR 039).
- **Putting the choices in Settings.** Rejected: the cook wouldn't see what this link says before sending it.
- **Adding `version` to `snapshotFromRecipe`.** Rejected: event menus use it too, and guests would read what their host changed.

## Consequences

- "No peanuts" can still hint at an allergy. The step shows the list first, and one switch hides it.
- The recipe's own words are shared as they are. A step or a tag the cook wrote that gives a reason is still on the page.
- Turning the name off and sharing again takes it off the page within a minute. A preview a chat app already drew keeps it.
- The Edge Functions can't import `shared/`, so `ingredientSwaps.ts` and `shareName.ts` are copied below a marker line in `_shared/recipes/`. `shareVersionCopies_test.ts` fails when they differ.
