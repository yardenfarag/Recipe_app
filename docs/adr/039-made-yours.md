# ADR 039: Made yours: what Pinch changes for a cook, and how it says so

**Status:** Accepted
**Date:** 2026-12-14
**Deciders:** Yarden (product)

## Context

Pinch is a recipe library: recipes come from anywhere and are fitted to the person cooking. The app already converted units, adapted to diets and knew the pantry, but nothing on a recipe said so.

## Decision

- **One line on every recipe says what Pinch did for this cook** ("For 2 · in grams · you have 6 of 9"), with a sheet to change each part. `shared/lib/madeYours.ts` decides what it says, for both apps. It lists only what is true for this recipe, and draws nothing when there is nothing to say.
- **Servings, units and the pantry need no AI and are never saved into the recipe.** The default servings change only what is shown: amounts and the amounts written in the steps (`startingServings.ts`, `convertStepAmounts.ts`). Batches of 12 or more, desserts and baking keep their own count. Anything that rewrites the recipe (a swap, a remix) gets the recipe's own amounts.
- **Changing ingredients needs a yes.** Adapting every new recipe stays off until the cook chooses it. Onboarding asks a cook with a diet or an avoid list, after showing a sample recipe changed by their answers. "Make every recipe mine" is marked Recommended, nothing is chosen in advance, and skipping means "ask me". Otherwise a recipe that doesn't fit their diet offers "Make it mine".
- **Every new cook sees the sample, also with nothing to adapt** (PIN-234). It shows the amounts for their servings and in their measures. The sample was "posted" in the measures they don't use, so there is always a real change to show, and the line claims only what changed.
- **"Make every recipe mine" covers recipes saved from the Hub too (PIN-233).** A Snap or a WhatsApp import is adapted before it is saved. A Hub recipe is saved as posted, at once, and adapted after (`shared/lib/hubFit.ts`), and only when it doesn't fit: it was checked and misses one of their diets, or has a food they avoid or always swap (`needsFitting`). One that fits costs no AI call.
  - The cook always wins. Nothing is written over a recipe they changed or deleted meanwhile, and nothing changes under an open sheet, the editor or cook mode. A recipe that was in the Library already is never adapted again.
  - When it fails, or the app closes first, the recipe stays as posted, with no error, and still offers "Make it mine".
  - Two at a time and 20 a day for one cook, counted on the device, so a full first-recipes pick can't use up the 40 adaptations and remixes a day the server allows.
  - The meal plan still saves Hub recipes as posted. It saves many at once, and already chooses by diet and avoid list.
- **The wording is "adapted for", never "safe for"**, and a cook with allergies is told to check the labels.
- **Pinch learns from notes only after asking.** The same wish ("less garlic") in the notes of two recipes makes it ask once. Notes are read on the device with word lists, in five languages, with no AI. A yes is kept in the kitchen profile (`tweaks`), listed in Settings → Recipe, and sent with every later adaptation. A no is remembered on the device.
- **A cook can also say it up front** (PIN-235). A few chips ("more garlic", "less salt") sit under the avoid list in onboarding, and in Settings → Recipe, and save to the same `tweaks`. They are only for foods with a word list, so one picked in Hebrew is found in a Spanish recipe after the cook changes language. Any other learned food is found only by its own name.
- **A note can become a change to its own recipe, after a yes** (PIN-237). Saving "less garlic next time" offers "Update my recipe" straight away, with the exact new amount ("Garlic: 2 cloves instead of 3 cloves"). `shared/lib/noteUpdate.ts` decides, for both apps.
  - Less or more of one ingredient with a measurable amount is worked out on the device, with no AI: about a third less or half as much again, at the nearest amount a kitchen can measure. `stepAmountChange.ts` changes the same amount where the steps quote it.
  - Leaving something out, a wish that fits several ingredients, and steps that can't be changed safely open the remix sheet with the request already made. Its preview, limits and errors are the usual ones.
  - Nothing is offered when there is no amount to change ("salt, to taste") or nothing less to measure (1 egg).
  - One question at a time: this recipe first, then the habit, then what the pantry used up. A no to this recipe doesn't answer the habit.
  - A no is remembered on the device for that note. Another note can offer again.
  - The note's words are never changed. `kitchen_original.from_note` keeps the note the change was made from, and while the two match the recipe says "Already in your recipe". Reverting removes it, so the note is a wish again.
  - A guest is offered only what the phone can work out, because remixes need an account. On a translated recipe the change is made to the words on screen, as a swap or a remix does.
- **`recipes.own_version` marks a recipe whose words changed since it was saved.** A database trigger sets it, so every way of saving is covered, old app versions too. Changing units, photos, tags, headings or the order of the ingredients doesn't set it. Going back to the original clears it, in a separate update after the text is saved.

## Alternatives

- **Adapting on by default.** Rejected: it changes someone's recipe, and costs a model call, without them asking.
- **Every note through a remix.** Rejected: "less garlic" would wait for the model and use one of the recipe's free remixes to change one number.
- **Changing only the ingredient list on the device.** Rejected: steps that say "add the 3 cloves" would disagree with it.
- **Deleting the note once it is in the recipe, or a column for "done".** Rejected: the first loses the cook's words, the second needs a migration for what the kept original already says.
- **Saving the servings into the recipe.** Rejected: the original amounts would be lost to rounding.
- **Comparing with the original on each Library load** instead of a column. The Library doesn't load the kept original, and a plain remix keeps none.

## Consequences

- Recipes edited or remixed before this change can't be found, so they aren't marked. Recipes adapted to the kitchen are.
- An app version from before this change that saves kitchen settings drops the learned `tweaks`.
- A migration that corrects saved ingredients or steps would mark those recipes "Your version". It must turn the trigger `recipes_mark_own_version` off while it runs.
- A plain remix or a hand edit clears the kept original (ADR 018), and "Already in your recipe" with it. Saving that same note again can then offer the change a second time.
- Calories and nutrition stay as they were after an on-device change, as after a swap.
- A new automatic change to what a recipe shows gets its own item in `madeYours.ts`.
- The home page shows the same thing on a sample pasta (`landing/try-it.mjs`). It repeats the rules of `shared/lib/sampleRecipe.ts`, because the static site can't import TypeScript; `scripts/try-it.test.mjs` fails when the two differ.
