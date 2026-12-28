# ADR 051: Search vectors come from voyage-4-large

**Status:** Proposed (PIN-116)
**Date:** 2026-12-27
**Deciders:** Yarden (to accept)

## Context

The next AI features (search by meaning, similar recipes, answers from a cook's own Library) all need to find recipes by what they mean. That takes an embedding: a list of numbers made from the recipe's text. Vectors from two models can't be compared, so changing the model later means making every vector again. Pinch works in five languages, and a Library often mixes them.

We measured 16 models on OpenRouter and Supabase's free built-in one, on 37 searches over 150 Hub recipes. The method, the limits and the numbers are in `docs/research/15-search-embeddings.md`.

## Decision

- **Model:** `mongodb/voyage-4-large` through OpenRouter, with the key we already have and `data_collection: 'deny'`, like every other model call.
- **Length:** 1,024 numbers, the model's own. It fits pgvector's index (limit 2,000).
- **Text:** title, ingredient names, tags and steps, without amounts, cut at 6,000 characters: `recipeSearchText(recipe, 'steps')`.
- **A stored recipe is sent as `document`, a search as `query`.** The model makes them differently.
- **Search merges two rankings:** nearest by vector, and today's word search. By place, not by score (reciprocal rank fusion).
- **Conditions are filtered, not searched for.** "Without baking", "vegan" and "under 30 minutes" are where the vector fails. Time, diets and appliances are already labels on the recipe.

The client is `_shared/llm/embeddings.ts` and the text is `_shared/recipes/recipeSearchText.ts`, so what we ship is what was measured.

## Options we didn't take

- **voyage-4** (88% against 89%): as good within the error of the test. It is the one to move to if price ever matters. At $0.02 less for 1,000 recipes it doesn't.
- **gte-small inside Edge Functions:** free and no outside call, but it finds 39%, and 14% in Arabic.
- **512 numbers:** the same score at half the storage. At a few thousand recipes the storage is a few megabytes, so we kept the model's own length.
- **Other makers** (Cohere, Google, Qwen, OpenAI, Perplexity): 6 points or more behind.

## Consequences

- One company serves this model. If it stops, every vector has to be made again with another model, for cents. The table therefore has the model's name in its key (PIN-117).
- A recipe has to be embedded again when its title, ingredients, tags or steps change.
- The recipe's text goes to one more provider, under the same no-storage, no-training rule as the others.
- Nothing decides yet when results are too far off to show. The feature that shows them has to.
