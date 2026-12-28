# Which embedding model finds the right recipe (PIN-116)

**Date:** 27 December 2026. **Decision:** ADR 051. **Full table:** `eval/results/search.md`.

## The question

A cook types "something creamy with chickpeas" or "ארוחה מהירה עם עוף". Today's search only finds a recipe that contains every word they typed. An embedding turns a text into a list of numbers that stands for its meaning, so a search can find recipes that mean the same thing in other words, or in another language. Which model does that best for Pinch's five languages, and which part of the recipe should it read?

## The answer

`voyage-4-large`, reading the title, ingredients, tags and steps, merged with today's word search.

| | Right recipes found in the top 10 | First result that is right (MRR) |
|---|---|---|
| **voyage-4-large + word search** | **89%** | 0.99 |
| voyage-4 + word search | 88% | 1.00 |
| cohere embed-5-pro + word search | 83% | 0.95 |
| perplexity pplx-embed-v2-context + word search (tags) | 82% | 0.94 |
| qwen3-embedding-8b, with an instruction (tags) | 80% | 0.95 |
| gemini-embedding-001 | 79% | 0.94 |
| openai text-embedding-3-large + word search (tags) | 69% | 0.86 |
| gte-small, built into Supabase and free | 39% | 0.58 |
| the app's search today | 13% | 0.24 |

Each row is the model's best text, and steps unless it says tags.

## How it was measured

- **Library:** 150 public Hub recipes: 60 English, 40 Hebrew, 28 Spanish, 16 Arabic, 6 Russian. Picked by a fixed shuffle, not by hand.
- **Searches:** 37, written for the test: 15 English, 9 Hebrew, 5 Spanish, 4 Arabic, 4 Russian. Three are a single exact word (oreo, sriracha, סילאן). Each has a line saying what counts as a match.
- **Right answers:** Claude Opus 5.6 and GPT-6.2 Sol each marked all 150 recipes for all 37 searches without seeing each other's marks. Both yes counts as right. When they disagreed the recipe is left out of that search. The result was then read through by the agent that built this, not by a cook.
- **Found in the top 10 (recall@10):** of the right recipes that could fit in ten places, how many are there.
- **MRR:** 1 when the first result is right, 0.5 when the second is the first right one, and so on.
- **Range:** the "behind the best" column redraws the searches 4,000 times to show how much of a gap could be luck.

## What we learned

1. **The Voyage 4 models lead, and the lead is not luck** against anything outside the family, apart from cohere embed-5-pro, where the range touches zero (0 to 11 points).
2. **voyage-4-large and voyage-4 are about equal** (−1 to 4 points). Large costs twice as much, but that is 4 cents against 2 for 1,000 recipes.
3. **More text is better.** With voyage-4-large: 81% on title and ingredients, 84% with tags, 88% with steps. The steps say what the title doesn't: baked or not, quick or slow.
4. **Merging with the word search helps a little** (88% to 89%, and Hebrew 73% to 77%), costs nothing, and did not lower any Voyage score. It is what keeps exact words like a brand name safe.
5. **Languages mix well.** For recipes in another language than the search, 88% are found. Today's search finds none.
6. **Shorter vectors are possible.** 512 numbers score the same as 1,024 here, 256 lose about 4 points.
7. **The free built-in model isn't usable:** 62% in English, 21% in Hebrew, 14% in Arabic.
8. **Speed:** about 0.3 s for one search, half a second at worst for 95 of 100.

## Where it still fails

- **"Without" and other conditions.** "קינוח בלי אפייה" (a dessert without baking) returns brownies and a baked chocolate cake. The model hears "dessert" and "baking" but not "without". The same happens with "under 30 minutes" and "vegan". Pinch already knows time, diets and the oven from labels, so a search feature should filter on those and use the vector for the rest.
- **Hebrew is the weakest language** at 77%, mostly because of the point above.
- **It always answers.** A vector search returns the ten nearest recipes even when none fit. A search feature needs a cut-off, which this eval does not set.

Two of these were taken up in PIN-118: conditions are read from the text and checked against the labels, and there is a cut-off (ADR 053).

## How far to trust this

- 37 searches are enough to tell 88% from 69%, not 88% from 86%.
- **Russian and Arabic are weak evidence:** 4 searches each, and only 6 Russian and 16 Arabic recipes, because the Hub has few.
- The two labelling models read the steps, which may favour the text with steps a little.
- 150 recipes is an ordinary library. The Hub has about 1,200 and is harder: more recipes compete for the ten places.

## Cost

The whole eval, labels included, cost about $1. For Pinch: about $0.04 for 1,000 recipes, and a search costs far less than a thousandth of a cent.
