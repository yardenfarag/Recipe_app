# ADR 052: The database queues recipes for their search vector

**Status:** Proposed (PIN-117)
**Date:** 2026-12-28
**Deciders:** Yarden (to accept)

## Context

ADR 051 picked the model and the text for search vectors. Every Library recipe and Hub card now needs one, and it has to be made again when the recipe changes. Nothing uses the vectors yet, so users see no change.

Recipes are written from many places: the phone and the web app write to the table directly (a save from the Hub, a new title, new tags, a remix, guest recipes moving to an account), and so do several Edge Functions and background jobs. The ticket suggested making the vector at each save.

## Decision

**A trigger notices, a job does the work.**

- A trigger on `recipes` and `recipe_cards` puts the row in `embedding_queue` when it is new, or when its title, ingredient names, steps or tags change. Amounts, servings and hearts don't count. If the trigger fails, the save goes through anyway.
- **A recipe waits until nobody has changed it for two minutes**, and every change starts the two minutes again (Yarden's request). Ten edits in a row make one vector, not ten. It also covers our own jobs, which often add tags right after a save.
- `embed-recipes` empties the queue, 20 recipes in one call to the model. A cron job calls it every minute while something is due.
- A row that fails is tried again after 10 minutes, then less and less often, up to every two hours.
- A vector is stored only if the recipe still has the text it was made from.

**Two tables**, `recipe_embeddings` and `recipe_card_embeddings`. Not a column on `recipes`: the model's name is in the key and the vector has no fixed length, so another model's vectors can be added beside these and the old ones dropped later. Library and Hub are apart because their access differs (a cook reads their own; the Hub's are for the server only) and so does their search.

**Only the Hub has a nearest-neighbour index (HNSW).** The ticket asks for one on everything. A cook's Library is searched within their own recipes, a few hundred rows, and reading them all is fast and exact. An index over everyone's recipes finds the nearest among all cooks first and then throws out other people's, so a cook could get two results, or none.

**Recipes from before this are not queued.** `backfill-embeddings` (admin only) fills them, so that spending starts when we decide. How to run it: `supabase/README.md`.

## What we measured

Locally, with the real model, on all 1,191 public Hub recipes and nine test ones:

| | |
|---|---|
| Making all 1,200 vectors | $0.046, 86 seconds, 13 calls to the function |
| Storage | 6.6 MB for the vectors, 9.5 MB for the index |
| Finding the nearest ten | under 0.3 ms with the index, 2.5 ms without |
| The index against an exact search | the same ten recipes for all ten searches we tried |

## Options we didn't take

- **At each save, in the functions:** most saves don't go through a function, and every new way to save would have to remember it.
- **A database webhook for each saved recipe:** one call for each row, nothing retries it, and importing 50 recipes makes 50 calls instead of 3.
- **Queue everything old in the migration:** it would start spending at the merge, with nobody watching.

## Consequences

- A new recipe can be searched by meaning two to three minutes after its last change. A feature that shows results has to accept that.
- Translations get no vector of their own. The model finds a recipe across languages (ADR 051), and a translation is the same dish.
- Hidden Hub cards have vectors too. The search has to leave them out.
- Changing the model, the length or the text means a new name (`RECIPE_EMBEDDING_NAME`), a new index for the Hub, and a backfill.
- A query on the Hub has to repeat the model's name and the cast to `vector(1024)`, or the index isn't used. PIN-118 should put that in one SQL function.
- Searching costs a request too: each search text is turned into a vector. The search box must wait until the cook stops typing, as the Hub's does today (250 ms), before it asks. That is part of PIN-118; nothing calls the model while typing yet.
