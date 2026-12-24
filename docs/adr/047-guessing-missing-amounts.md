# ADR 047: Guessing the amounts a source left out

**Status:** Accepted (Yarden asked for it on 24 Dec 2026). The details below were decided in the build and are listed in the pull request.
**Date:** 2026-12-24
**Deciders:** Yarden (product)

## Context

Many videos show the food going in and never say how much. The extraction never invents an amount, so those ingredients were saved blank and read "not in the source". A video with three hot chocolates came in with 26 ingredients and no amount at all: a correct import nobody can cook from.

It is common. On 24 Dec 2026, 611 of 1,124 full saved recipes had at least one blank amount, 144 had half or more blank, and 49 had nothing else. 702 of 1,167 Hub cards had at least one.

## Decision

**Pinch guesses each missing amount and always says it is a guess.** It reads "≈ 180 ml", with one line on the recipe that explains "≈". It costs no extra credit and there is no button.

- **The guess sits next to the source's answer, never in its place.** The ingredient keeps `quantity: 0` and gets `guess: { metric, spoons }`. Everything that compares recipes in the database reads name, quantity, unit and part, so a guess doesn't mark a recipe as the cook's own version, or clear its labels, notes or translations. Older apps ignore the field and show the blank as before.
- **A separate call makes it** (`amount_guesses`, `enrich/guessAmounts.ts`). Letting the extraction fill blanks would mix guesses with what the source said, with no way to tell them apart later. The call sees the whole recipe and answers only for the blank rows.
- **Grams are enough.** Each guess has a metric side and a cups-and-spoons side. Food that is weighed, like meat and pasta, has no cups, so the metric amount stands for both. At first such a guess was thrown away, which left 14 of the first 80 recipes with a blank.
- **On import**, extract-recipe runs it after the servings and part headings are known. Out of time or a failed call never fails the import; the sweep picks the recipe up.
- **Existing recipes**: the `fill-recipe-estimates` job takes up to 20 saved recipes and 20 Hub cards every 10 minutes, newest first. One that keeps a blank is tried up to three times, an hour apart (`amounts_tries`), and again when its ingredients change. The save adds only `guess`, and only if the recipe is still the one that was read.
- **Used like any amount**: servings, metric or cups, cook mode, the shopping list, and Pinchat, which is told it is a guess. A remix keeps the guesses of the ingredients it keeps. A cook who types an amount replaces the guess.
- **Left alone**: "to taste", recipes the cook wrote by hand, and treats for pets. The prompt also leaves out what could make someone ill in a wrong amount, such as curing salt.
- **Not in the data for search engines.** Hub pages show guesses to people, but `recipeIngredient` keeps to what the source said.

## How good the guesses are

`eval/amounts.ts` hides every amount of 24 Hub recipes and compares the guesses with the source's. GPT-6 Luna was within 2x for 91% of the main ingredients and 83% of the small ones. GPT-6.1 Terra was no better (89% and 73%) at ten times the price. Most imports have some amounts to go by, which this test doesn't.

So a guess is a sensible starting point, not a tested recipe. That is why "≈" and its line are always there.

## Consequences

- Items added to the shopping list carry the guessed amount without "≈": it is only what to buy.
- The cookbook PDF shows "≈" without the line that explains it.
- Calories were estimated before the guesses and are not worked out again from them.
- The rule for a blank amount is written twice, in `amountGuess.ts` and in `recipe_has_blank_amounts`. Change both.
