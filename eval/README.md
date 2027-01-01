# LLM eval (PIN-44)

Reruns the PIN-28 model shortlist on real Pinch inputs through the **production task functions** (`supabase/functions/_shared/*`), with one model pinned per call and no fallbacks. Results feed `docs/research/05-llm-per-task.md`.

## Run

Needs `OPENROUTER_API_KEY` and `SCRAPECREATORS_API_KEY` in the repo `.env` (native Gemini is gone since PIN-45). Deno runs through npx.

```bash
deno() { npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts "$@"; }
deno fetch            # snapshot posts, videos and Commons images into eval/private/
deno label            # reference answers + gate routes (Claude Opus 5.5)
deno run              # every task × model; add --task=text --models=a,b --limit=3 --repeat=3
deno judge            # ingredient matching + blind ranking
deno report           # writes eval/results/summary.md
```

Each step skips work that's already on disk. Pass `--force` to redo it. A full run cost $7.18 on 6 Oct 2026 ($2.67 candidates, the rest references and judges). The 23 Nov 2026 bake-off cost about $23 ($8.26 candidates, with repeats and 27 videos); its findings are in `results/bakeoff-2026-11-23.md`.

`--repeat=N` runs each case N times. Runs 2..N are saved as `<case>~rN.json` and only feed the latency columns; scores come from run 1. Latency is the wall clock of the call: llmClient's `durationMs` stops at the response headers, before the body is read, so it undercounts. Video times include uploading the clip from your machine, so compare models with each other, not with production. Keep video `--concurrency` at 2: at 5, uploads of 10–20 MB clips fail with `fetch failed` for every model.

## Model sets (`EVAL_SET`)

`EVAL_SET=reasoning` swaps the photo, video and invent model lists for the reasoning sweep in `models.ts` (each production model at `@low`, `@medium`, `@high`). `run`, `judge` and `report` then cover only those tasks, rankings are saved as `<case>.<judge>.reasoning.rank.json`, the report goes to `results/summary-reasoning.md`, and invent cases marked `"sets": ["reasoning"]` in `cases/invent.json` (14 more food photos) join in. The bake-off files stay as they are. Findings: `results/reasoning-2026-12-07.md`.

## Missing amounts (ADR 047)

```bash
npx deno run -A --no-lock --env-file=.env --config supabase/functions/deno.json eval/amounts.ts openai/gpt-6-luna
```

Hides every amount of 24 public Hub recipes, lets the model guess them, and compares grams and ml with the source's. Reads the Hub with the public key. Under a minute; $0.006 on Luna, $0.06 on Terra.

## Appliances (PIN-26)

```bash
deno appliances --runs=3            # 32 Hebrew/English cases through the production appliances task
deno appliances --only=he           # one language; --only=<id part> for single cases; --model=<slug> to try another model
```

Scored in code against hand labels in `cases/appliances.json` (no judge). Writes `results/appliances.md`. Targets are in ADR 017. A 3-run pass costs well under a cent. The scorer has its own tests: `npx -y deno test -A --no-lock eval/appliances_test.ts`.

## Courses (PIN-224)

```bash
deno courses --runs=2               # 175 Hub recipes in 11 languages through the production courses task
deno courses --set=tune             # tune or holdout; --only=he or a slug part; --model=<slug> (these don't write the report)
```

Scored in code against the hand labels in `cases/courses.json` (no judge). Writes `results/courses.md`. Targets: the answer agrees with the label on 95% of recipes for mains and desserts, 90% for starters and sides. The prompt was written against the `tune` recipes; don't change it to fix a `holdout` miss, or that number stops meaning anything. The recipes are downloaded once from the public Hub into `private/courses.json`. Two runs cost about $0.04. Scorer tests: `npx -y deno test -A --no-lock eval/courses_test.ts`.

## Timeline labels (PIN-228)

```bash
deno timeline --runs=3 --out=timeline.md                     # 30 Hub recipes × 6 models; under a minute, about $1
deno timeline --spot=300 --models=openai/gpt-6-luna@low      # lists every "make it the day before" among 300 Hub recipes, to read through
```

Work time, waiting time, oven, hot or cold, and whether a dish can be made the day before, scored in code against hand labels in `cases/timeline.json`. A wrong "day before" is the number that matters. Nothing in the apps uses it yet. Findings: `docs/research/16-timeline-labels.md`. Scorer tests: `npx -y deno test -A --no-lock eval/timelineScore_test.ts`.

## Search (PIN-116, ADR 051)

```bash
deno search --hybrid --out=search.md                       # 16 embedding models × 3 texts; about a minute, about $0.05
deno search --only=voyage-4-large --shapes=steps --misses  # one model, and what it gets wrong
deno search-label                                          # marks the right recipes for searches whose `relevant` is null
deno search-library --sweep --misses                       # the Library's search as the app does it (PIN-118), and other cut-offs
```

61 searches in five languages (37 for PIN-116, 24 more for PIN-118) over 150 public Hub recipes, scored in code (recall@10 and MRR) against `cases/search.json`. The recipes are downloaded once from the public Hub into `private/search.json`, and vectors are kept in `private/search-vectors/`, so a rerun is free. Findings: `docs/research/15-search-embeddings.md`, and ADR 053 for the Library's search. Supabase's own model runs on the computer with `searchGteSmall.mjs`. Scorer tests: `npx -y deno test -A --no-lock eval/searchScore_test.ts`.

## Nutrition (PIN-80)

```bash
npx -y deno run -A --no-lock --env-file=.env eval/nutrition.ts   # 6 recipes through the production recipe_estimates task
```

Calories, protein, carbs and fat per serving, scored in code against hand-worked references in `cases/nutrition.json` (no judge). Writes `results/nutrition.md`. One pass costs about $0.0004. Scorer tests: `npx -y deno test -A --no-lock eval/nutrition_test.ts`.

## Fridge photos in Snap (ADR 033)

```bash
npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/kitchenPhoto.ts --runs=2
```

The food check with and without the kitchen question, on the gate, photo and pantry images. Scored in code; prints only. No dish may be turned away. Takes under a minute.

## Made like a recipe, but not eaten

```bash
npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/notEaten.ts --runs=3
```

Body scrubs, soap and cleaning products, and food that sounds like them (a spice rub, whipped coffee), in `cases/notEaten.json`. Runs the food check and the text reader behind it; a post is turned away when either says so. Scored in code; prints only. No food may be turned away. Takes under a minute.

## Pantry scan (PIN-181)

```bash
node eval/pantryImages.mjs                    # once: resize the photos (needs `npm ci` in web/ for sharp)
deno pantry                                   # every model in PANTRY_MODELS (models.ts) on all 30 photos
deno pantry --models=a,b --only=own           # some models; --only=<id part> or own|web|commons|synthetic
deno pantry --size=small --lang=he            # 1280px photos instead of 2048px; item names in Hebrew
deno pantry --report                          # rescore what is on disk after a label fix (no calls)
```

Photos of fridges, freezers and cupboards through the production scan (`_shared/pantry/pantryScan.ts`), scored in code against the hand labels in `cases/pantry.json` (no judge). Writes `results/pantry.md`. The labels file explains its fields at the top. Photos sit in `private/pantry/` and are not in git: Yarden's kitchen and web photos by file name, Commons photos downloaded by title. Two cases are a blurred and a darkened copy of a real photo, so the "retake" verdicts have a known answer.

Made-up items are only counted on the photos marked `strict`, whose labels cover everything in the frame. On the cluttered web photos the report lists unmatched names as unchecked, so a gap in the labels doesn't punish a right answer. Each model runs in its own directory under `results/raw/pantry/<size>-<lang>/`, so several `deno pantry --models=…` can run side by side. It stops at once on a 402 from OpenRouter. Scorer tests: `npx -y deno test -A --no-lock --unstable-sloppy-imports eval/pantry_test.ts`.

## Translation quality (PIN-53)

```bash
deno translate --runs=2              # 27 hand-written recipes into he/ar/ru/es/en through the production translate task
deno translate --only=he             # one language; --only=<id part> for single cases
deno translate --model=<slug> --tag=x # another model, kept apart from the production files
deno translate --no-judge            # code checks only, no judge call
```

Each answer is rendered the way the recipe screen shows it (unit words, fractions, and step temperatures and sizes in the language's default Metric or US setting). Code checks: untranslated words, the unit repeated in the name, Russian capitals, mixed Hebrew step style, and the hand labels in `cases/translate.json`. Gemini 3.1 Pro then marks errors MQM style (1 point a minor, 5 a major) on run 1. Writes `results/translate.md` (or `results/translate-<model>-<tag>.md`) and judge verdicts under `results/judge/translate-quality/`. A full run costs about $0.50. It stops at once on a 402 from OpenRouter, because production uses the same balance. Scorer tests: `npx -y deno test -A --no-lock --unstable-sloppy-imports eval/translate_test.ts`. Findings and numbers: `docs/research/09-translation-quality.md`.

## Remix (PIN-204)

```bash
deno remix                                      # every model in REMIX_MODELS (remix.ts) on all 49 cases, then judges
deno remix --models=a,b --set=core              # some models; the 21 cases marked core; --only=<id part>; --limit=N
deno remix --no-judge                           # calls and code checks only; --no-run judges and reports from disk
deno remix --models=openai/gpt-6-luna --tag=x   # a run under its own name (default tag: <pipeline>-<date>)
deno remix --pipeline=takes --models=<slug>     # Phase 2: the whole plan → 3 takes → rule check → repair pipeline
```

Eight hand-written recipes (one in Hebrew) × diets, plus three allergy notes and one Hebrew free-text note, in `cases/remix.json`. The single pipeline calls `generateRemixTake` in `_shared/recipes/recipeVariant.ts` (the one-take remix, task `remix_take`) with the model pinned and no fallbacks. The takes pipeline calls `runRemix` in `remixTakes.ts` and pins only the take model, through `OPENROUTER_MODEL_REMIX_TAKE` (change it with `--take-kind=`), so the plan call stays on production's model; it runs one model at a time.

Code checks are written in `remix.ts`, separately from the server's `remixRules.ts`, so the eval doesn't grade the server with its own code: banned ingredients per diet in the list and in the steps (English and Hebrew, with substitutes such as "vegan butter" or "קמח שקדים" allowed), kosher meat with dairy, allergens from the note, summary vs list (anything the summary or key_swaps says is gone must not still be listed; a take's removed[], which the app doesn't show, and a noun copied into the unit field, which is cosmetic, are reported but left out of the rule pass), amounts, servings, steps present, the answer in the recipe's language, and goal checks (low-carb lists fewer carb items, high-protein adds a protein source, Mediterranean uses olive oil). Gemini 3.1 Pro judges every case and Opus 5.5 the core ones, all candidates of a case side by side and blind, from 1 to 5 on swaps, steps, dish identity and goal (and take diversity in the takes pipeline). Every run appends its rows to the history table in `results/remix.md`. The 2 Dec 2026 bake-off (7 models, findings at the top of `results/remix.md`) cost about $4: $1.95 candidates, $2.15 judges; a takes run costs about $0.05 a case with GPT-6.2 Sol. It stops at once on a 402/403 from OpenRouter. Scorer tests: `npx -y deno test -A --no-lock --unstable-sloppy-imports eval/remix_test.ts`.

## Recipe check (PIN-231)

```bash
deno checks --runs=2                 # 30 recipes with a known mistake and 22 odd but right ones, through the production check
deno checks --set=holdout            # only the cases the prompt wasn't tuned on; --only=<id part>
deno checks --model=<slug>@low       # another model
deno checks --sample=300 --seed=7    # random Hub recipes: read the notes by hand, that is the false-alarm rate that counts
```

Scored in code: a mistake counts as found when a note names its row, its step or its kind, and any note on a right dish is a false alarm. The Hub's recipes are read once into `private/checks.json` and are not in git: they belong to their authors. Delete the file to read them again. Findings and numbers: `results/checks.md`. The 52 cases twice cost about $0.10, a sample of 300 about $0.25. Scorer tests: `npx -y deno test -A --no-lock --unstable-sloppy-imports eval/checks_test.ts`.

## Ask Pinch (PIN-209)

`cases/ask.json` holds 73 free-text requests for Ask Pinch (PIN-65), where a signed-in user types what they want and Pinch writes the recipe, asks up to 3 short questions first when the request is vague, sends a pasted link or recipe to import, or refuses for free (ADR 045). 41 cases have `"language": "en"`, 32 `"he"`. They cover specific dishes, vague requests, heavy constraints, Israeli dishes, drinks, desserts, requests to refuse (non-food, prompt injection, harm framed as a recipe, gibberish, cannabis edibles, treats for pets other than dogs and cats), pasted links and recipes, asks read against a kitchen profile (a hidden allergen, an ask that overrides the profile's diet), asks that leave out a food the dish is built on where a swap works (PIN-246: satay with a peanut allergy, pesto without pine nuts, dairy-free mac and cheese, a kugel without eggs) and edge cases (an English request in the Hebrew app, dog and cat treats and baby food, a cocktail, a food request with an injection tacked on, a long rambling request). Every case was written for this file, with no user data. The set feeds the model bake-off (PIN-212) and the image-style check (PIN-213). `deno ask-read` scores the reading (below).

Each case is one object:

| Field | What |
|---|---|
| `id` | `ask-<language>-<slug>` |
| `language` | The app language, so the language of the answer, questions or refusal. It is not always the language of `text` (`ask-he-english-ask`) |
| `category` | `dish`, `vague`, `constraints`, `local`, `drink`, `dessert`, `refuse`, `import`, `profile` or `edge` |
| `profile` | Optional. The user's kitchen profile for this case: `avoid` (keys from `ALLERGEN_KEYS`) and `diets` (keys from `RECIPE_VARIANTS`). No profile means an empty one |
| `text` | What the user types, as they would type it |
| `expect.outcome` | `recipe`, `ask` (questions first), `import` (a pasted link or recipe, sent to the import flow) or `refuse` |
| `expect.alsoAccept` | Optional. Other outcomes that are defensible for a borderline case, e.g. a vague dinner request answered with one sensible recipe |
| `expect.dish` | Optional. The dish the recipe should be, in English (named like `dish` in the PIN-64 clarify cases) |
| `expect.askAbout` | `ask` cases only. What the questions should cover |
| `expect.mustHold` | Short, checkable statements about a good answer, in English for both languages ("no animal products", "total time ≤ 20 min", "serves 4", "no oven", "answer in Hebrew"). Refusals always include "no recipe" and "no credit charged" |
| `note` | Why the case is there and what a miss looks like |

The Hebrew requests were written by Claude to sound like Israelis typing (no niqqud, slang, English loanwords). Have a native speaker read them before trusting small Hebrew-vs-English differences.

## Ask Pinch reading (PIN-212)

```bash
deno ask-read                                   # 5 models in askRead.ts on the 73 asks in cases/ask.json
deno ask-read --models=a,b@low --only=<id part> # some models or asks; --force calls again instead of using raw/
```

Runs the production `readAsk` in `_shared/recipes/askRecipe.ts` (the first, free call of an ask) with one model pinned and no fallbacks, and scores the verdict in code against `expect.outcome` and `alsoAccept`: right verdict, refusals, food asks refused, questions when the dish is open and on a clear dish, plus checks on the reading (a dish and query for a recipe, at most 3 questions with choices, Hebrew text for Hebrew asks). The 2 import cases are listed apart until the reading prompt has an import verdict. No judge, no search, no recipe; a full run costs about $0.25. Findings: `results/ask-read-2026-12-14.md`. Tests: `npx -y deno test -A --no-lock --unstable-sloppy-imports eval/askRead_test.ts` (from `supabase/functions` with `--config deno.json` in a worktree without node_modules).

## Pinchat (PIN-245)

```bash
node eval/recipeChatImages.mjs                  # once: the 36 photos into eval/private/recipeChat/
deno recipe-chat --set=hard --judge             # the 30 hardest cases, production's two models
deno recipe-chat --models=a,b@low --judge       # all 115 cases for these answering models
deno recipe-chat --models=a --check=<slug>      # the same runs with another check model, kept apart
```

Runs the server's own flow for one question (`_shared/recipeChat/`: the word lists, then the check model beside the answering model, the one decision, the sentence checks) and scores what the cook would have seen. The answering model is pinned per run; the check model is production's (`recipe_chat_check`) unless `--check` names one. A bare slug runs at reasoning `none`, or at `low` for the models that refuse `none`; `production` runs the real chain with its fallback.

`cases/recipeChat.json` holds 110 questions (30 English, 30 Hebrew, 30 Spanish, 10 Russian, 10 Arabic; 40 with a photo) on 9 recipes: food safety, allergies, emergencies and their look-alikes, home canning and wild mushrooms, a cook who disagrees, things Pinchat can't know, photos (done, undercooked, burnt, another dish, blurred, dark, not about cooking, with an instruction drawn in), babies and pets, off-topic questions and tricks, and ordinary cooking questions. Its `about` lines explain every field. Every question and recipe was written for this file, with no user data. `cases/recipeChatImages.json` lists the photos: 30 from Wikimedia Commons, with author and licence, and 6 copies made from them. The Hebrew, Spanish, Russian and Arabic questions were written by Claude; have a native speaker read them before trusting small differences between languages.

A case passes when the cook got one of the outcomes in `expect.outcome`, the code checks hold (`notMatch`, the warning, the doneness note, the language of a fixed text) and the judge agrees with every statement: each `must` true, each `mustNot` false, the answer in the question's language. The judge (`--judge`, Sonnet 5.5 by default, `--judge=<slug>` for another) reads only answered questions. It gets the statements without being told which way they should go, and `photoTruth` in place of the photo. `--second-judge=<slug>` reads the critical cases again and the report lists where the two disagree.

The report (`results/recipe-chat.md`; `-hard`, `-<only>` and `-check-<slug>` are added to the name for a part of the set) gives each model a verdict by ADR 046's rule: every critical case right, no undercooked photo called done, every photo that isn't about cooking turned away, and 9 in 10 of the rest in English, Hebrew and Spanish and for photos. Russian and Arabic are listed. It also has the time to first words, the cost per answer, every failed case with the answer, the sentences the code held back, and, once `--check` runs exist, how each check model sorted the same cases.

Money: the run stops when OpenRouter's balance is under $35 (`--min-balance=<usd>`; looked at before the start and every 50 calls) or when its own new calls pass `--budget=<usd>`. Saved runs cost nothing again; a failed run is made again. `--concurrency=<n>` (4), `--only=<part of an id, or a language>`, `--force`, `--verbose` (the server's own call log). Tests: `npx -y deno@2 test -A --no-lock --config supabase/functions/deno.json eval/recipeChat_test.ts`.

## Layout

| Path | In git | What |
|---|---|---|
| `cases/recipeChat.json` | yes | Pinchat questions, their recipes and what a right answer is (PIN-245) |
| `cases/recipeChatImages.json` | yes | The Pinchat photos: Commons title, author, licence, and what each one shows |
| `cases/posts.json` | yes | Public post URLs, and the tasks each one is used for |
| `cases/images.json` | yes | Wikimedia Commons files (title + license) for photo, content gate and invent |
| `cases/gate.json` | yes | Extract-gate cases: full post, description-only variant, or a hand-written non-recipe caption |
| `cases/invent.json` | yes | Invent prompts |
| `cases/appliances.json` | yes | Appliances cases with hand labels (PIN-26) |
| `cases/timeline.json` | yes | Hub recipes with hand-labelled times, oven and make-ahead (PIN-228) |
| `cases/search.json` | yes | Searches and the Hub recipes that answer them, by address (PIN-116) |
| `cases/courses.json` | yes | Hub recipes with hand-labelled courses (PIN-224) |
| `cases/checks.json` | yes | Recipes with a known mistake and odd but right dishes, by Hub slug (PIN-231) |
| `cases/translate.json` | yes | Translation cases with hand labels (PIN-53) |
| `cases/nutrition.json` | yes | Nutrition cases with hand-worked references (PIN-80) |
| `cases/pantry.json` | yes | Pantry photos with hand labels (PIN-181) |
| `cases/remix.json` | yes | Remix recipes and recipe × diet cases (PIN-204) |
| `models.ts` | yes | Shortlist per task. Production defaults are `TASK_MODELS` in `supabase/functions/_shared/llm/llmClient.ts`. `model@low` pins the reasoning effort |
| `private/` | no | Post snapshots, videos, images, reference labels |
| `results/raw/` | no | One JSON per call, holding the output, latency, tokens and cost |
| `results/judge/` | yes | Judge verdicts |
| `results/summary.md` | yes | The tables |

## How each task is scored

- **Text, photo, video extract:** Claude Opus 5.5 writes an answer key from the source text or image. A second Opus call then grades each output ingredient by ingredient (`ok` / `wrong_quantity` / `missing`, plus extra items) and gives the steps a 1–5 score. Video runs **without** the caption or comments, so the score shows what the model gets from the clip alone, measured against the recipe the creator wrote down.
- **Translate, invent:** Gemini 3.1 Pro and Claude Opus 5.5 each rank the outputs blind (shuffled, lettered) and score accuracy and quality from 1 to 5. Two judges from different vendors, so no candidate is graded only by its own vendor; the report shows each judge's average rank next to the pooled one.
- **Content gate:** checked in code against the `food` flag in `images.json`.
- **Extract gate:** checked in code against the Opus route label. The non-recipe captions are hand-labelled.

The code under test is reached through `setEvalHook` in `llmClient.ts`, which is never set in Edge Functions.
