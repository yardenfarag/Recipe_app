# ADR 053: The Library search finds by words on the device and by meaning on the server

**Status:** Proposed (PIN-118)
**Date:** 2026-12-28
**Deciders:** Yarden (to accept; "free with a daily limit" is decided)

## Context

The Library's search box finds a recipe only when every typed word is in its title, ingredients or tags. In the eval that finds 10% of the right recipes for searches like "something creamy with chickpeas". ADR 051 picked the model for search vectors and ADR 052 keeps one for every recipe. This is the first feature that uses them.

Two problems were left open: the vectors don't hear conditions ("without baking", "under 30 minutes"), and a vector search always has an answer, even when nothing fits.

## Decision

**Two searches, one list.** The word search runs on the device as before: at once, on every keystroke, offline too. For longer searches the app also asks `search-library`, which turns the text into a vector and calls `search_recipes`. What the words find is shown first and the rest is added below, so nothing on screen moves when the answer arrives. ADR 051 said to merge by place (reciprocal rank fusion); words first scores the same and is calmer to look at.

**When it asks.** Two words or more, or one word that finds nothing (a Spanish cook's "galletas" finds cookies saved in English). It waits until the cook has not typed for 400 ms, drops late answers, and remembers the last 30 for five minutes. While it looks and the words have found nothing, the page shows card outlines, not "nothing found".

**Conditions are read on the device**, in the five languages (`shared/lib/searchConditions.ts`): a time limit, nine diets, no oven, no cooking, and foods to leave out. They are checked against the recipe's own time, diet and appliance labels, and its ingredients through the avoid list's word lists, which work across languages. Both searches keep them, so "cookies without eggs" is right offline too; until now it looked for eggs. The whole text still goes to the model: taking the conditions out first scored the same or worse.

**Three cuts.** The server drops recipes that score under 0.28. The app then drops those more than 0.2 behind the best one that keeps the conditions, and shows 12 at most.

**The merge is in `shared/`, not in SQL** as the ticket suggested. The app already holds the whole Library, translations included, and its word search knows Hebrew prefixes and plurals. Doing it again in SQL would give two word searches that slowly differ. `search_recipes` returns ids and scores only.

**It runs as the cook.** `search_recipes` is `security invoker` and filters on `auth.uid()`, so row level security applies as well.

**Free, 300 searches a day** (`library_search`). That costs less than a tenth of a cent. It stops a runaway script, not a cook. Past it, or when anything fails, the word search is what they get, with no error message.

**What a cook searches for is not logged or stored.** Successful searches are only counted (`ai_usage_daily`); failures get a usage row without the text.

## What we measured

61 searches over 150 Hub recipes; 11 of them have no right answer (`eval/results/search-library.md`).

| | Right recipes found in the top 10 | Hebrew |
|---|---|---|
| words only, as before | 10% | 9% |
| words, with conditions read | 18% | 13% |
| meaning only | 84% | 74% |
| meaning and words merged | 83% | 76% |
| **the app: both, conditions read, with the cuts** | **88%** | **84%** |

- About half of what is shown is right (49%), the best answers first. A smaller gap than 0.2 shows fewer wrong ones, but loses recipes in another language than the search, which score lower: at 0.12, Hebrew falls to 69%.
- With libraries of 12 recipes, drawn from the same ones, a search shows 3 or 4 of them, not all 12.
- Nonsense and "how to change a tire" show nothing. A dish the cook doesn't have ("beef wellington") shows the nearest ones they do.
- The real function answers in about half a second on a developer's computer.

## Consequences

- The floor belongs to this model. A new model needs the eval again (`deno search-library --sweep`).
- The cuts were set on the same searches they are scored on, so expect a little less in real use.
- A recipe is found by meaning a few minutes after it is saved or changed (ADR 052), and by its words at once.
- Leaving out a food is a search filter, not an allergy check.
- The other pickers (a dish for an event, recipes for a collection) use the word search with conditions, without the meaning.
