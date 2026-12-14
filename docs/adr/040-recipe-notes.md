# ADR 040: Notes on a recipe that looks wrong

**Status:** Accepted
**Date:** 2026-12-14
**Deciders:** Yarden (product)

## Context

Some recipes can't be cooked as written: an oven with no temperature, steps that stop halfway, butter in the steps and not in the list (PIN-231). A check over the whole Hub found something in about 8 of 100 recipes. Cooks notice at the stove.

## Decision

- **A recipe is checked while it is imported, and nobody waits for it.** extract-recipe starts the check (`recipeCheck.ts`) next to its last steps. Notes ready when the answer goes out go with it. Later ones are put on the saved copy and the Hub card (`remember_recipe_check`), and a page opened meanwhile asks for them once. A failed check shows nothing and never fails an import.
- **A wrong note is worse than a missed one.** The limit is 1 good recipe in 100 with a wrong note. The model has to argue against each note before it says it is sure, and only notes it is sure about, on mistakes that would spoil the dish or make someone ill, are kept: three at most. Change the prompt or the model only with the eval (`deno checks`, `eval/results/checks.md`), reading a random sample by hand.
- **A note says what looks off, never that the recipe is wrong, and gives no fix.** A recipe without notes shows nothing: no "Checked" mark, which would promise more than a check can.
- **`check_notes` on `recipes` and `recipe_cards`** holds the notes: null is not checked, an empty list is nothing to say. Each note has its text in the recipe's language and in the five app languages, written by the same call.
- **Notes belong to the exact words that were checked.** A database trigger clears them when an ingredient, an amount or a step changes, in any app version. They aren't checked again: the cook has just looked at the recipe themselves.
- **"Got it" empties the list on the cook's own copy.** The Hub card keeps its notes for others.

## Alternatives

- **Waiting for the check in the import.** Rejected: two to five more seconds on every import, for notes on one recipe in twelve.
- **Translating the notes in a second call.** Rejected: three seconds more, for the same quality from the same model.
- **Fixed sentences per kind of mistake.** Rejected: "6 tablespoons of salt looks like a lot for 1.5 kg of chicken" is what helps, and that needs the recipe's own amounts.
- **Suggesting the fix.** Left out: a guessed temperature is worse than none.

## Consequences

- Recipes imported before this have no notes. The admin function `backfill-checks` checks the Hub's older cards; recipes people saved before aren't checked.
- A recipe adapted to the cook's kitchen during the import starts without notes, as its words are no longer the ones checked.
- A migration that corrects the words of saved recipes clears their notes.
- The public recipe pages (`/recipes/…`) don't show the notes; the Hub in the apps does.
