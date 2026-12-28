# Can AI read what a cooking timeline needs from the steps? (PIN-228)

**Date:** 28 December 2026. **Answer: yes, well enough to build on.** Full table: `eval/results/timeline.md`.

A timeline for an event needs to know, for each dish, how much is work and how much is waiting, the oven temperature, whether it is eaten hot, and whether it can be made the day before. Recipes have none of this as data. PIN-228 asks to try reading it from the steps of about 30 real Hub recipes before building anything.

## Results

30 Hub recipes in five languages, six models, three runs each:

| Model | Wrongly "make it the day before" | Found, of those that can be | Hot or cold | Oven temperature | Work time | Waiting time | 1,000 recipes |
|---|---|---|---|---|---|---|---|
| **GPT-6 Luna, low reasoning** | **0 of 42** | 87% | 100% | 100% | 100% | 100% | **$0.23** |
| Claude Sonnet 5.6, low | 0 of 42 | 100% | 100% | 100% | 98% | 95% | $6.04 |
| Claude Haiku 5.5 | 0 of 42 | 73% | 100% | 100% | 100% | 98% | $0.23 |
| GPT-6.1 Terra, low | 0 of 42 | 83% | 100% | 97% | 100% | 96% | $1.43 |
| GPT-6.2 Sol, low | 0 of 42 | 63% | 100% | 98% | 100% | 94% | $2.59 |
| GPT-6 Luna, no reasoning | 0 of 42 | 70% | 100% | 93% | 97% | 100% | $0.12 |

"0 of 42" is 14 dishes that don't keep, asked three times. Times count as right inside the range a fair reader could give, with five minutes or a fifth to spare.

## The most important check: never "make it ahead" when it wouldn't keep

14 dishes is a small sample, and the instructions were written by someone who had read those 30 recipes. So Luna also answered for **300 Hub recipes, 286 of them new**, and every "yes" was read through. It said yes to 102.

- **None was unsafe or plainly wrong.** They are stews, soups, curries, meatballs in sauce, casseroles, set desserts, cakes and cookies. No fish, seafood, fried food or leaf salad.
- **About five need a word of care:** chicken whose skin goes soft, two crumb or crunchy coatings that soften, a casserole with avocado (add it on the day), and broccoli soup with crisp bacon (same).
- **Several contain cooked rice.** It keeps only if it is cooled and put in the fridge quickly. The app should say so with any dish that has rice.

When it is wrong, it is wrong on the careful side: it says "on the day" for things that would have kept, such as meatballs and baked sweet potato patties. The ticket asks for exactly that.

## Recommendation

- **Go with option A from the ticket:** AI labels each recipe once, and the app's own rules build the timeline.
- **Model:** GPT-6 Luna with low reasoning. The whole Hub (about 1,200 recipes) would cost about 30 cents.
- **Use every label as measured**, with two rules in code on top: "make it the day before" is a suggestion, and dishes with rice get the cooling note.
- **Before a label is shown to people, a cook should read the 102 "yes" answers.** Run the command below; it takes about a minute.

## What to know before trusting this

- **The right answers were written by the agent that built the test, not by a cook.** They were written before any model ran. Six dishes where cooks would disagree (banoffee pie, for example) are left out of the "day before" score.
- **Work and waiting time have wide right answers.** The recipes are vague, so the ranges are too. Good enough for "start the lamb at four", not to the minute.
- **Only three Hebrew mains and one Russian recipe.** Nothing went wrong there, but that is thin.
- **13–17% of recipes got a different "day before" answer in one of three runs** with Luna, all on dishes where either answer is safe. Labelling once and storing it hides this from people.
- **Two oven temperatures:** the test accepts any that the recipe states. A timeline that plans the oven needs all of them, and which step each belongs to. That was not tested.
- **Making part of a dish ahead** (a marinade, a sauce) was answered but not scored.

## Run it again

```bash
npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts timeline --runs=3 --out=timeline.md
npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts timeline --spot=300 --models=openai/gpt-6-luna@low
```

The first costs about $1 and the second about 7 cents.
