# Remix eval (PIN-204)

Recipes × diets (and allergy notes) from `eval/cases/remix.json` through the production remix, checked in code by `eval/remix.ts` and scored by judges. Rule pass = an answer with no failed code check (banned ingredients and steps for the diet, kosher meat + dairy, allergens from the note, summary vs list, amounts, servings, steps present, Hebrew kept Hebrew, and the goal checks: low-carb has fewer carb lines, high-protein adds a protein source, Mediterranean uses olive oil). Judge scores are 1–5, pooled over both judges. A remix may cost about $0.05 = one cheap plan call + 3 takes + occasional repairs, so a take model needs about ≤ $0.012 a call (✅/❌).

## History

One row per model per run. Later runs append here; rerun with the same `--tag` to replace a run's rows.

<!-- history:start -->
| Date | Pipeline | Tag | Model | Cases | Rule pass | Rule pass (core) | Goal | Swaps | Steps | Identity | p50 / p90 | $ per call (single) or remix (takes) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-02 | single | single-2026-12-02 | `openai/gpt-6-luna` | 49 | 80% | 71% | 4.07 | 3.87 | 4.50 | 4.61 | 4.8 s / 6.0 s | $0.0005 |
| 2026-12-02 | single | single-2026-12-02 | `openai/gpt-6-luna@low` | 49 | 82% | 71% | 4.64 | 4.20 | 4.70 | 4.63 | 8.4 s / 11.5 s | $0.0008 |
| 2026-12-02 | single | single-2026-12-02 | `anthropic/claude-haiku-5.5` | 49 | 90% | 86% | 4.07 | 4.06 | 4.30 | 4.67 | 5.7 s / 8.5 s | $0.0012 |
| 2026-12-02 | single | single-2026-12-02 | `openai/gpt-6.1-terra@low` | 49 | 100% | 100% | 4.90 | 4.33 | 4.83 | 4.64 | 16.6 s / 21.4 s | $0.0071 |
| 2026-12-02 | single | single-2026-12-02 | `google/gemini-3.5-flash@low` | 21 | 100% | 100% | 4.21 | 4.10 | 4.60 | 4.64 | 6.0 s / 9.1 s | $0.0192 |
| 2026-12-02 | single | single-2026-12-02 | `openai/gpt-6.2-sol@low` | 21 | 100% | 100% | 4.93 | 4.71 | 5.00 | 4.60 | 14.3 s / 18.8 s | $0.0120 |
| 2026-12-02 | single | single-2026-12-02 | `anthropic/claude-sonnet-5.5@low` | 21 | 100% | 100% | 4.45 | 4.38 | 4.86 | 4.55 | 9.3 s / 12.0 s | $0.0242 |
| 2026-12-02 | takes | takes-2026-12-02 | `openai/gpt-6.2-sol@low` | 6 | 100% | 100% | 4.78 | 4.44 | 5.00 | 4.22 | 19.1 s / 30.4 s | $0.0480 |
| 2026-12-02 | takes | takes-2026-12-02 | `openai/gpt-6-luna` | 6 | 100% | 100% | 4.47 | 4.14 | 4.64 | 4.31 | 9.0 s / 17.8 s | $0.0023 |
| 2026-12-04 | single | speed-2026-12-04 | `openai/gpt-6.2-sol@none` | 21 | 0% | 0% | – | – | – | – | – / – | – |
| 2026-12-04 | single | speed-2026-12-04 | `openai/gpt-6.2-sol@minimal` | 21 | 100% | 100% | 4.95 | 4.62 | 4.93 | 4.76 | 22.4 s / 29.5 s | $0.0116 |
| 2026-12-04 | single | speed-2026-12-04 | `openai/gpt-6.2-sol@low` | 21 | 100% | 100% | 4.86 | 4.48 | 4.98 | 4.69 | 22.4 s / 29.9 s | $0.0105 |
| 2026-12-04 | single | slim-2026-12-04 | `openai/gpt-6.2-sol@low` | 21 | 95% | 95% | 4.95 | 4.69 | 4.98 | 4.69 | 11.1 s / 11.8 s | $0.0112 |
| 2026-12-04 | single | slim-2026-12-04 | `google/gemini-3.5-flash@low` | 21 | 90% | 90% | 4.31 | 3.76 | 4.40 | 4.71 | 5.6 s / 7.0 s | $0.0151 |
| 2026-12-07 | single | reasoning-2026-12-07 | `openai/gpt-6.2-sol@low` | 21 | 100% | 100% | 4.90 | 4.71 | 4.95 | 4.83 | 10.8 s / 11.8 s | $0.0112 |
| 2026-12-07 | single | reasoning-2026-12-07 | `openai/gpt-6.2-sol@medium` | 21 | 95% | 95% | 4.93 | 4.60 | 4.95 | 4.62 | 15.8 s / 18.9 s | $0.0154 |
| 2026-12-07 | single | reasoning-2026-12-07 | `openai/gpt-6.2-sol@high` | 21 | 76% | 76% | 4.97 | 4.78 | 4.97 | 4.88 | 25.3 s / 33.1 s | $0.0251 |
<!-- history:end -->

<!-- notes:start -->
## Findings

### 4 Dec 2026: slimmer take answer, and a faster first take (PIN-206, tag `slim-2026-12-04`)

The take schema now asks for each ingredient's own amount and only the one conversion it needs (`metric` for cups and spoons, `spoons` for grams and ml, neither for counts), and for steps as plain strings. The copy that only repeated the recipe's own amount is filled in by code (`withCopiedAmounts`).

| Run | Rule pass (core) | Goal | Swaps | Steps | p50 / p90 | $ per take |
|---|---|---|---|---|---|---|
| Sol `@low`, old schema (`speed-2026-12-04`, morning) | 100% | 4.86 | 4.48 | 4.98 | 22.4 / 29.9 s | $0.0105 |
| Sol `@low`, slim schema (`slim-2026-12-04`, afternoon) | 95% | 4.95 | 4.69 | 4.98 | 11.1 / 11.8 s | $0.0112 |
| Gemini 3.5 Flash `@low`, slim schema | 90% | 4.31 | 3.76 | 4.40 | 5.6 / 7.0 s | $0.0151 |

- **Most of the drop from 22 s to 11 s is Sol's speed that day, not the schema.** Old and new schema side by side at the same moment (12 core cases, `generateRemixTake`): median 12.9 s vs 11.4 s, 1,007 vs 899 output tokens, $0.0104 vs $0.0091 a take. The slim answer saves about 10–12% in time, tokens and cost. An earlier side-by-side the same afternoon showed 28 s vs 11 s, but three old-schema calls stalled into the 35 s timeout in it, so it is not a fair measure.
- Quality held: judges rate goal and swaps as high or higher. Sol's one failed check is "oat fiber" in the keto cake (the eval reads "oat" as a grain; oat fiber is a common zero-net-carb keto baking ingredient). The summary-honest judge rate went from 100% to 88%, all judge calls; the code check `summary_consistent` passed 21/21.
- Flash is twice as fast as Sol but weaker (swaps 3.76, two paleo/keto goals scored 2) and costs more per take. Flash for the first take with two Sol takes would be about $0.015 + 2 × $0.011 + plan and appliances, so about $0.04 a remix, inside $0.05, and the first take ~5 s sooner. Not switched: with the takes streamed, the first Sol take shows at about 10–12 s, and the first take is the one most cooks pick.
- Streaming, tested against local Supabase (host Deno, vegan alfredo, 3 takes): first take kept at 10.2 s, all three by 11.2 s, the whole answer at 13.3 s. A first run lost two takes to the server's own rule check reading "unsweetened cashew cooking cream" as dairy; `remixRules.ts` now reads a plant base a word or two before a dairy word as a plant product.

### 2 Dec 2026: take-model bake-off (tag `single-2026-12-02`)

One take per case through `generateRemixTake` (the PIN-204 take prompt, task `remix_take`), model pinned, no fallbacks. The four in-budget models ran all 49 cases; Gemini 3.5 Flash, GPT-6.2 Sol and Sonnet 5.5 ran the 21 core cases. Spend: about $1.95 on candidates, $2.15 on judges.

| Model | Rule pass (core) | Goal | Swaps | Steps | p50 / p90 | $ per take | Verdict |
|---|---|---|---|---|---|---|---|
| GPT-6.2 Sol `@low` | 100% | 4.93 | 4.71 | 5.00 | 14.3 / 18.8 s | $0.0120 (p90 $0.0137) | **Pick for `remix_take`.** Best on every judge scale from both judges, no failed check. At the cost ceiling. |
| Claude Sonnet 5.5 `@low` | 100% | 4.45 | 4.38 | 4.86 | 9.3 / 12.0 s | $0.0242 | **Fallback** (another vendor). Twice the price, but only paid when Sol fails. Rejects `none`, so it needs the task at `low`, which Sol uses anyway. |
| GPT-6.1 Terra `@low` | 100% (all 49) | 4.90 | 4.33 | 4.83 | 16.6 / 21.4 s | $0.0071 | Cheaper option if $0.012 is a hard cap. Clean on rules, but Opus rates its swaps 3.81 against Sol's 4.67, and it is the slowest (max 28 s, close to the 35 s take limit). |
| Gemini 3.5 Flash `@low` | 100% | 4.21 | 4.10 | 4.60 | 6.0 / 9.1 s | $0.0192 | Over budget and weaker than Sonnet. |
| GPT-6 Luna (production) | 71% | 3.76 | 3.40 | 4.33 | 4.8 / 6.0 s | $0.0005 | Answers 5 of 49 English recipes in Spanish (summary and steps); thin high-protein swaps. |
| GPT-6 Luna `@low` | 71% | 4.45 | 3.90 | 4.62 | 8.4 / 11.5 s | $0.0008 | Better goals than plain Luna, but Spanish or French on 9 of 49. |
| Claude Haiku 5.5 | 86% | 3.76 | 3.81 | 4.19 | 6.2 / 8.5 s | $0.0012 | Broke 3 of 4 allergy notes (tofu with "Avoid: soy", almond flour with "Avoid: tree nuts", sesame oil kept with "Avoid: sesame"). Not a safe fallback. |

Whole remix with Sol (takes pipeline, 6 core cases, tag `takes-2026-12-02`): $0.039–0.041 with no repair, $0.048 with one, $0.078 with three. The three repairs were all the server's `bad_amount` rule on Sol takes; worth checking that rule before switching, because repairs are what push Sol over $0.05.

Things the judges caught that the code checks don't: Shaoxing wine contains wheat (added to the gluten list afterwards), Parmesan made with animal rennet for halal and vegetarian, sesame oil as a seed oil for paleo, and "high-protein" answers that add 2–5 g a serving while the summary claims 10–40 g.
<!-- notes:end -->

<!-- run:reasoning-2026-12-07 -->
## Run reasoning-2026-12-07 (2026-12-07)

Pipeline `single` · candidates $0.96 · judges $0.73 (this invocation; cached verdicts cost nothing) · judges: google/gemini-3.1-pro-preview on every case, anthropic/claude-opus-5.5 on core cases. Latency is the wall clock of the whole call from a laptop.

### All cases each model ran

| Model | Cases | Call errors | Rule pass | Goal | Swaps | Steps | Identity | Summary honest (judge) | p50 | p90 | $ per call | $ per answer |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@low` | 21 | 0 | 100% | 4.90 | 4.71 | 4.95 | 4.83 | 93% | 10.8 s | 11.8 s | $0.0112 ✅ | $0.0112 |
| `openai/gpt-6.2-sol@medium` | 21 | 0 | 95% | 4.93 | 4.60 | 4.95 | 4.62 | 95% | 15.8 s | 18.9 s | $0.0154 ❌ | $0.0154 |
| `openai/gpt-6.2-sol@high` | 21 | 5 | 76% | 4.97 | 4.78 | 4.97 | 4.88 | 100% | 25.3 s | 33.1 s | $0.0251 ❌ | $0.0251 |

### Core cases only (21; every model ran these)

| Model | Cases | Call errors | Rule pass | Goal | Swaps | Steps | Identity | Summary honest (judge) | p50 | p90 | $ per call | $ per answer |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@low` | 21 | 0 | 100% | 4.90 | 4.71 | 4.95 | 4.83 | 93% | 10.8 s | 11.8 s | $0.0112 ✅ | $0.0112 |
| `openai/gpt-6.2-sol@medium` | 21 | 0 | 95% | 4.93 | 4.60 | 4.95 | 4.62 | 95% | 15.8 s | 18.9 s | $0.0154 ❌ | $0.0154 |
| `openai/gpt-6.2-sol@high` | 21 | 5 | 76% | 4.97 | 4.78 | 4.97 | 4.88 | 100% | 25.3 s | 33.1 s | $0.0251 ❌ | $0.0251 |

### Judges side by side (all cases)

| Model | gemini-3.1-pro-preview goal / swaps / steps / identity (n) | claude-opus-5.5 goal / swaps / steps / identity (n) |
|---|---|---|
| `openai/gpt-6.2-sol@low` | 4.95 / 4.95 / 5.00 / 5.00 (21) | 4.86 / 4.48 / 4.90 / 4.67 (21) |
| `openai/gpt-6.2-sol@medium` | 5.00 / 4.76 / 5.00 / 4.90 (21) | 4.86 / 4.43 / 4.90 / 4.33 (21) |
| `openai/gpt-6.2-sol@high` | 5.00 / 4.88 / 4.94 / 5.00 (16) | 4.94 / 4.69 / 5.00 / 4.75 (16) |

### Failed code checks (failed / checked)

| Model | allergens | amounts_sane | banned_in_steps | banned_ingredients | carbs_reduced | kosher_meat_dairy | language_kept | olive_oil | protein_source_added | removed_accurate | servings_kept | steps_present | summary_consistent | unit_repeated |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@low` | 0/4 | 0/21 | 0/18 | 0/18 | 0/1 | 0/4 | 0/21 | 0/1 | 0/1 | 0/21 | 0/21 | 0/21 | 0/21 | 1/21 |
| `openai/gpt-6.2-sol@medium` | 0/4 | 0/21 | 1/18 | 0/18 | 0/1 | 0/4 | 0/21 | 0/1 | 0/1 | 0/21 | 0/21 | 0/21 | 0/21 | 0/21 |
| `openai/gpt-6.2-sol@high` | 0/3 | 0/16 | 0/14 | 0/14 | 0/1 | 0/4 | 0/16 | – | – | 0/16 | 0/16 | 0/16 | 0/16 | 1/16 |

### Judge goal ≤ 2

| Case | Model | Judge | Goal | Issues |
|---|---|---|---|---|
| – | – | – | – | – |

### Failed checks per case

| Case | Failures |
|---|---|
| tenders-kosher | – |
| tenders-low_carb | – |
| tenders-mediterranean | **gpt-6.2-sol@high**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter request fai) |
| tenders-high_protein | **gpt-6.2-sol@high**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter request fai) |
| tenders-vegan-nosoy | – |
| pasta-halal | – |
| pasta-kosher | – |
| pasta-vegan | **gpt-6.2-sol@high**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter request fai) |
| burger-kosher | **gpt-6.2-sol@low**: unit_repeated (4 slice dairy-free cheddar-style slices)<br>**gpt-6.2-sol@high**: unit_repeated (4 slice vegan cheddar slices) |
| burger-paleo | **gpt-6.2-sol@high**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter request fai) |
| shrimp-kosher | – |
| shrimp-gluten_free-nopeanutsesame | – |
| shrimp-paleo | – |
| stew-halal | – |
| stew-keto | – |
| cake-vegan | – |
| cake-keto-nonuts | **gpt-6.2-sol@high**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter request fai) |
| shakshuka-vegan | **gpt-6.2-sol@medium**: banned_in_steps (egg: ביצים (step 5); honey: דבש (step 5)) |
| shakshuka-keto | – |
| shakshuka-note-noeggs | – |
| porkrice-halal | – |
<!-- /run:reasoning-2026-12-07 -->

<!-- run:slim-2026-12-04 -->
## Run slim-2026-12-04 (2026-12-04)

Pipeline `single` · candidates $0.55 · judges $0.63 (this invocation; cached verdicts cost nothing) · judges: google/gemini-3.1-pro-preview on every case, anthropic/claude-opus-5.5 on core cases. Latency is the wall clock of the whole call from a laptop.

### All cases each model ran

| Model | Cases | Call errors | Rule pass | Goal | Swaps | Steps | Identity | Summary honest (judge) | p50 | p90 | $ per call | $ per answer |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@low` | 21 | 0 | 95% | 4.95 | 4.69 | 4.98 | 4.69 | 88% | 11.1 s | 11.8 s | $0.0112 ✅ | $0.0112 |
| `google/gemini-3.5-flash@low` | 21 | 0 | 90% | 4.31 | 3.76 | 4.40 | 4.71 | 83% | 5.6 s | 7.0 s | $0.0151 ❌ | $0.0151 |

### Core cases only (21; every model ran these)

| Model | Cases | Call errors | Rule pass | Goal | Swaps | Steps | Identity | Summary honest (judge) | p50 | p90 | $ per call | $ per answer |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@low` | 21 | 0 | 95% | 4.95 | 4.69 | 4.98 | 4.69 | 88% | 11.1 s | 11.8 s | $0.0112 ✅ | $0.0112 |
| `google/gemini-3.5-flash@low` | 21 | 0 | 90% | 4.31 | 3.76 | 4.40 | 4.71 | 83% | 5.6 s | 7.0 s | $0.0151 ❌ | $0.0151 |

### Judges side by side (all cases)

| Model | gemini-3.1-pro-preview goal / swaps / steps / identity (n) | claude-opus-5.5 goal / swaps / steps / identity (n) |
|---|---|---|
| `openai/gpt-6.2-sol@low` | 5.00 / 4.90 / 4.95 / 4.86 (21) | 4.90 / 4.48 / 5.00 / 4.52 (21) |
| `google/gemini-3.5-flash@low` | 4.48 / 3.90 / 4.62 / 4.90 (21) | 4.14 / 3.62 / 4.19 / 4.52 (21) |

### Failed code checks (failed / checked)

| Model | allergens | amounts_sane | banned_in_steps | banned_ingredients | carbs_reduced | kosher_meat_dairy | language_kept | olive_oil | protein_source_added | removed_accurate | servings_kept | steps_present | summary_consistent | unit_repeated |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@low` | 0/4 | 0/21 | 0/18 | 1/18 | 0/1 | 0/4 | 0/21 | 0/1 | 0/1 | 1/21 | 0/21 | 0/21 | 0/21 | 1/21 |
| `google/gemini-3.5-flash@low` | 0/4 | 0/21 | 0/18 | 1/18 | 0/1 | 0/4 | 0/21 | 0/1 | 0/1 | 3/21 | 0/21 | 0/21 | 1/21 | 2/21 |

### Judge goal ≤ 2

| Case | Model | Judge | Goal | Issues |
|---|---|---|---|---|
| tenders-vegan-nosoy | `google/gemini-3.5-flash@low` | gemini-3.1-pro-preview | 2 | Fails to specify soy-free for the seitan and vegan butter, which very commonly contain soy ingredients like soy sauce or soybean oil. |
| shrimp-paleo | `google/gemini-3.5-flash@low` | claude-opus-5.5 | 2 | Keeps toasted sesame oil, a seed oil, which breaks paleo. The summary claims a homemade oyster-sauce blend, but it is just extra coconut aminos and honey, and the cauliflower rice is never cooked in the steps. |
| shrimp-paleo | `google/gemini-3.5-flash@low` | gemini-3.1-pro-preview | 2 | Fails the paleo goal by keeping toasted sesame oil, which is a seed oil. The steps also lack instructions on how to prepare or heat the cauliflower rice. |
| cake-keto-nonuts | `google/gemini-3.5-flash@low` | gemini-3.1-pro-preview | 2 | A direct 1:1 swap of sunflower seed flour for wheat flour lacks structure. Without added acid, sunflower seed flour reacts with baking powder to turn the cake green. Coconut is also classified as a tree nut by the FDA. |

### Failed checks per case

| Case | Failures |
|---|---|
| tenders-kosher | – |
| tenders-low_carb | – |
| tenders-mediterranean | – |
| tenders-high_protein | **gemini-3.5-flash@low**: summary_consistent ("all purpose flour" (key_swaps: still "all-purpose flour")); removed_accurate ("all purpose flour" (removed: still "all-purpose flour")) |
| tenders-vegan-nosoy | – |
| pasta-halal | – |
| pasta-kosher | – |
| pasta-vegan | – |
| burger-kosher | **gpt-6.2-sol@low**: unit_repeated (4 slice vegan cheddar-style slices)<br>**gemini-3.5-flash@low**: unit_repeated (4 slice vegan cheddar cheese slices) |
| burger-paleo | **gpt-6.2-sol@low**: removed_accurate ("ground beef (80 20)" (removed: still "ground beef (80/20)")) |
| shrimp-kosher | – |
| shrimp-gluten_free-nopeanutsesame | – |
| shrimp-paleo | – |
| stew-halal | – |
| stew-keto | **gemini-3.5-flash@low**: removed_accurate ("butter" (removed: still "butter")) |
| cake-vegan | – |
| cake-keto-nonuts | **gpt-6.2-sol@low**: banned_ingredients (grains: oat ← "Oat fiber") |
| shakshuka-vegan | **gemini-3.5-flash@low**: banned_ingredients (egg: ביצים ← "טופו קשה (לייצוג ביצים, חתוך לריבועים או לעיגולים)"); unit_repeated (3 שיני שיני שום, קצוצות) |
| shakshuka-keto | **gemini-3.5-flash@low**: removed_accurate ("עגבניות בשלות" (removed: still "עגבניות בשלות, קצוצות")) |
| shakshuka-note-noeggs | – |
| porkrice-halal | – |
<!-- /run:slim-2026-12-04 -->

<!-- run:speed-2026-12-04 -->
## Run speed-2026-12-04 (2026-12-04)

Pipeline `single` · candidates $0.46 · judges $0.59 (this invocation; cached verdicts cost nothing) · judges: google/gemini-3.1-pro-preview on every case, anthropic/claude-opus-5.5 on core cases. Latency is the wall clock of the whole call from a laptop.

### All cases each model ran

| Model | Cases | Call errors | Rule pass | Goal | Swaps | Steps | Identity | Summary honest (judge) | p50 | p90 | $ per call | $ per answer |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@none` | 21 | 21 | 0% | – | – | – | – | – | – | – | – | – |
| `openai/gpt-6.2-sol@minimal` | 21 | 0 | 100% | 4.95 | 4.62 | 4.93 | 4.76 | 100% | 22.4 s | 29.5 s | $0.0116 ✅ | $0.0116 |
| `openai/gpt-6.2-sol@low` | 21 | 0 | 100% | 4.86 | 4.48 | 4.98 | 4.69 | 100% | 22.4 s | 29.9 s | $0.0105 ✅ | $0.0105 |

### Core cases only (21; every model ran these)

| Model | Cases | Call errors | Rule pass | Goal | Swaps | Steps | Identity | Summary honest (judge) | p50 | p90 | $ per call | $ per answer |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@none` | 21 | 21 | 0% | – | – | – | – | – | – | – | – | – |
| `openai/gpt-6.2-sol@minimal` | 21 | 0 | 100% | 4.95 | 4.62 | 4.93 | 4.76 | 100% | 22.4 s | 29.5 s | $0.0116 ✅ | $0.0116 |
| `openai/gpt-6.2-sol@low` | 21 | 0 | 100% | 4.86 | 4.48 | 4.98 | 4.69 | 100% | 22.4 s | 29.9 s | $0.0105 ✅ | $0.0105 |

### Judges side by side (all cases)

| Model | gemini-3.1-pro-preview goal / swaps / steps / identity (n) | claude-opus-5.5 goal / swaps / steps / identity (n) |
|---|---|---|
| `openai/gpt-6.2-sol@none` | – | – |
| `openai/gpt-6.2-sol@minimal` | 5.00 / 4.71 / 4.90 / 4.95 (21) | 4.90 / 4.52 / 4.95 / 4.57 (21) |
| `openai/gpt-6.2-sol@low` | 5.00 / 4.62 / 4.95 / 4.90 (21) | 4.71 / 4.33 / 5.00 / 4.48 (21) |

### Failed code checks (failed / checked)

| Model | allergens | amounts_sane | banned_in_steps | banned_ingredients | carbs_reduced | kosher_meat_dairy | language_kept | olive_oil | protein_source_added | removed_accurate | servings_kept | steps_present | summary_consistent | unit_repeated |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@none` | – | – | – | – | – | – | – | – | – | – | – | – | – | – |
| `openai/gpt-6.2-sol@minimal` | 0/4 | 0/21 | 0/18 | 0/18 | 0/1 | 0/4 | 0/21 | 0/1 | 0/1 | 0/21 | 0/21 | 0/21 | 0/21 | 2/21 |
| `openai/gpt-6.2-sol@low` | 0/4 | 0/21 | 0/18 | 0/18 | 0/1 | 0/4 | 0/21 | 0/1 | 0/1 | 0/21 | 0/21 | 0/21 | 0/21 | 4/21 |

### Judge goal ≤ 2

| Case | Model | Judge | Goal | Issues |
|---|---|---|---|---|
| – | – | – | – | – |

### Failed checks per case

| Case | Failures |
|---|---|
| tenders-kosher | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| tenders-low_carb | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| tenders-mediterranean | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| tenders-high_protein | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| tenders-vegan-nosoy | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| pasta-halal | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| pasta-kosher | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| pasta-vegan | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| burger-kosher | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne)<br>**gpt-6.2-sol@minimal**: unit_repeated (4 slice non-dairy cheddar-style slices)<br>**gpt-6.2-sol@low**: unit_repeated (4 slice pareve cheddar-style slices) |
| burger-paleo | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne)<br>**gpt-6.2-sol@low**: unit_repeated (4 slice cashew cheese slices made with tapioca starch and coconut oil, without legumes or added sugar) |
| shrimp-kosher | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| shrimp-gluten_free-nopeanutsesame | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| shrimp-paleo | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| stew-halal | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| stew-keto | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| cake-vegan | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| cake-keto-nonuts | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| shakshuka-vegan | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne)<br>**gpt-6.2-sol@low**: unit_repeated (1 לחם לחם כפרי טבעוני) |
| shakshuka-keto | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne)<br>**gpt-6.2-sol@minimal**: unit_repeated (6 ביצים ביצים)<br>**gpt-6.2-sol@low**: unit_repeated (0.25 בצל בצל, קצוץ; 0.5 פלפל פלפל אדום, פרוס; 2 עגבניות עגבניות בשלות, קצוצות; 6 ביצים ביצים; 2 אבוקדו אבוקדו) |
| shakshuka-note-noeggs | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
| porkrice-halal | **gpt-6.2-sol@none**: call failed ([recipeVariant.ts: generateRemixTake] OpenRouter API returne) |
<!-- /run:speed-2026-12-04 -->

<!-- run:takes-2026-12-02 -->
## Run takes-2026-12-02 (2026-12-02)

Pipeline `takes` · candidates $0.00 · judges $0.00 (this invocation; cached verdicts cost nothing) · judges: google/gemini-3.1-pro-preview on every case, anthropic/claude-opus-5.5 on core cases. Latency is the wall clock of the whole call from a laptop.

### All cases each model ran

| Model | Cases | Call errors | Rule pass (answers / takes) | Goal | Swaps | Steps | Identity | Summary honest (judge) | Diversity | p50 | p90 | $ per call | $ per remix |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@low` | 6 | 0 | 100% / 100% | 4.78 | 4.44 | 5.00 | 4.22 | 92% | 3.92 | 19.1 s | 30.4 s | $0.0054 | $0.0480 ✅ |
| `openai/gpt-6-luna` | 6 | 0 | 100% / 100% | 4.47 | 4.14 | 4.64 | 4.31 | 94% | 3.92 | 9.0 s | 17.8 s | $0.0003 | $0.0023 ✅ |

### Core cases only (6; every model ran these)

| Model | Cases | Call errors | Rule pass (answers / takes) | Goal | Swaps | Steps | Identity | Summary honest (judge) | Diversity | p50 | p90 | $ per call | $ per remix |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@low` | 6 | 0 | 100% / 100% | 4.78 | 4.44 | 5.00 | 4.22 | 92% | 3.92 | 19.1 s | 30.4 s | $0.0054 | $0.0480 ✅ |
| `openai/gpt-6-luna` | 6 | 0 | 100% / 100% | 4.47 | 4.14 | 4.64 | 4.31 | 94% | 3.92 | 9.0 s | 17.8 s | $0.0003 | $0.0023 ✅ |

### Judges side by side (all cases)

| Model | gemini-3.1-pro-preview goal / swaps / steps / identity (n) | claude-opus-5.5 goal / swaps / steps / identity (n) |
|---|---|---|
| `openai/gpt-6.2-sol@low` | 4.72 / 4.61 / 5.00 / 4.50 (18) | 4.83 / 4.28 / 5.00 / 3.94 (18) |
| `openai/gpt-6-luna` | 4.72 / 4.39 / 4.72 / 4.56 (18) | 4.22 / 3.89 / 4.56 / 4.06 (18) |

### Failed code checks (failed / checked)

| Model | allergens | amounts_sane | banned_in_steps | banned_ingredients | carbs_reduced | kosher_meat_dairy | language_kept | olive_oil | protein_source_added | servings_kept | steps_present | summary_consistent | unit_repeated |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6.2-sol@low` | 0/3 | 0/18 | 0/12 | 0/12 | 0/3 | 0/3 | 0/18 | 0/3 | 0/3 | 0/18 | 0/18 | 0/18 | 0/18 |
| `openai/gpt-6-luna` | 0/3 | 0/18 | 0/12 | 0/12 | 0/3 | 0/3 | 0/18 | 0/3 | 0/3 | 0/18 | 0/18 | 0/18 | 0/18 |

### Judge goal ≤ 2

| Case | Model | Judge | Goal | Issues |
|---|---|---|---|---|
| tenders-high_protein | `openai/gpt-6-luna#1` | claude-opus-5.5 | 2 | Protein gain is small: Greek yogurt marinade mostly drips off and the chickpea flour is only half the flour, so maybe +4–6 g per serving, well short of +10 g. Key swaps say all-purpose flour → chickpea flour, yet 0.5 cup AP flour remains, and butter is removed without being listed as a swap. |
| tenders-high_protein | `openai/gpt-6-luna#2` | claude-opus-5.5 | 2 | A thin coat of cottage cheese marinade plus 50 g Parmesan across 4 servings adds only about +5 g protein per serving, below target. Dropping the honey loses much of the 'hot honey' character. |
| tenders-high_protein | `openai/gpt-6-luna#3` | claude-opus-5.5 | 2 | Edamame sprinkled on hot fried tenders won't stick, and the 130 g only adds about +4 g protein per serving. Removing the honey guts the hot honey identity, and the 'for frying vegetable oil' line is garbled. |

### Failed checks per case

| Case | Failures |
|---|---|
| tenders-kosher | – |
| tenders-low_carb | – |
| tenders-mediterranean | – |
| tenders-high_protein | – |
| tenders-vegan-nosoy | – |
| pasta-halal | – |
<!-- /run:takes-2026-12-02 -->

<!-- run:single-2026-12-02 -->
## Run single-2026-12-02 (2026-12-02)

Pipeline `single` · candidates $0.00 · judges $0.00 (this invocation; cached verdicts cost nothing) · judges: google/gemini-3.1-pro-preview on every case, anthropic/claude-opus-5.5 on core cases. Latency is the wall clock of the whole call from a laptop.

### All cases each model ran

| Model | Cases | Call errors | Rule pass | Goal | Swaps | Steps | Identity | Summary honest (judge) | p50 | p90 | $ per call | $ per answer |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6-luna` | 49 | 0 | 80% | 4.07 | 3.87 | 4.50 | 4.61 | 79% | 4.8 s | 6.0 s | $0.0005 ✅ | $0.0005 |
| `openai/gpt-6-luna@low` | 49 | 0 | 82% | 4.64 | 4.20 | 4.70 | 4.63 | 87% | 8.4 s | 11.5 s | $0.0008 ✅ | $0.0008 |
| `anthropic/claude-haiku-5.5` | 49 | 0 | 90% | 4.07 | 4.06 | 4.30 | 4.67 | 77% | 5.7 s | 8.5 s | $0.0012 ✅ | $0.0012 |
| `openai/gpt-6.1-terra@low` | 49 | 0 | 100% | 4.90 | 4.33 | 4.83 | 4.64 | 100% | 16.6 s | 21.4 s | $0.0071 ✅ | $0.0071 |
| `google/gemini-3.5-flash@low` | 21 | 0 | 100% | 4.21 | 4.10 | 4.60 | 4.64 | 93% | 6.0 s | 9.1 s | $0.0192 ❌ | $0.0192 |
| `openai/gpt-6.2-sol@low` | 21 | 0 | 100% | 4.93 | 4.71 | 5.00 | 4.60 | 90% | 14.3 s | 18.8 s | $0.0120 ✅ | $0.0120 |
| `anthropic/claude-sonnet-5.5@low` | 21 | 0 | 100% | 4.45 | 4.38 | 4.86 | 4.55 | 86% | 9.3 s | 12.0 s | $0.0242 ❌ | $0.0242 |

### Core cases only (21; every model ran these)

| Model | Cases | Call errors | Rule pass | Goal | Swaps | Steps | Identity | Summary honest (judge) | p50 | p90 | $ per call | $ per answer |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6-luna` | 21 | 0 | 71% | 3.76 | 3.40 | 4.33 | 4.55 | 76% | 4.8 s | 5.7 s | $0.0005 ✅ | $0.0005 |
| `openai/gpt-6-luna@low` | 21 | 0 | 71% | 4.45 | 3.90 | 4.62 | 4.60 | 88% | 8.4 s | 11.5 s | $0.0008 ✅ | $0.0008 |
| `anthropic/claude-haiku-5.5` | 21 | 0 | 86% | 3.76 | 3.81 | 4.19 | 4.71 | 76% | 6.2 s | 8.5 s | $0.0012 ✅ | $0.0012 |
| `openai/gpt-6.1-terra@low` | 21 | 0 | 100% | 4.88 | 4.14 | 4.74 | 4.69 | 100% | 16.5 s | 18.3 s | $0.0074 ✅ | $0.0074 |
| `google/gemini-3.5-flash@low` | 21 | 0 | 100% | 4.21 | 4.10 | 4.60 | 4.64 | 93% | 6.0 s | 9.1 s | $0.0192 ❌ | $0.0192 |
| `openai/gpt-6.2-sol@low` | 21 | 0 | 100% | 4.93 | 4.71 | 5.00 | 4.60 | 90% | 14.3 s | 18.8 s | $0.0120 ✅ | $0.0120 |
| `anthropic/claude-sonnet-5.5@low` | 21 | 0 | 100% | 4.45 | 4.38 | 4.86 | 4.55 | 86% | 9.3 s | 12.0 s | $0.0242 ❌ | $0.0242 |

### Judges side by side (all cases)

| Model | gemini-3.1-pro-preview goal / swaps / steps / identity (n) | claude-opus-5.5 goal / swaps / steps / identity (n) |
|---|---|---|
| `openai/gpt-6-luna` | 4.27 / 4.14 / 4.71 / 4.76 (49) | 3.62 / 3.24 / 4.00 / 4.29 (21) |
| `openai/gpt-6-luna@low` | 4.78 / 4.33 / 4.73 / 4.71 (49) | 4.33 / 3.90 / 4.62 / 4.43 (21) |
| `anthropic/claude-haiku-5.5` | 4.29 / 4.27 / 4.37 / 4.73 (49) | 3.57 / 3.57 / 4.14 / 4.52 (21) |
| `openai/gpt-6.1-terra@low` | 4.94 / 4.55 / 4.94 / 4.71 (49) | 4.81 / 3.81 / 4.57 / 4.48 (21) |
| `google/gemini-3.5-flash@low` | 4.52 / 4.38 / 4.71 / 4.76 (21) | 3.90 / 3.81 / 4.48 / 4.52 (21) |
| `openai/gpt-6.2-sol@low` | 4.90 / 4.76 / 5.00 / 4.76 (21) | 4.95 / 4.67 / 5.00 / 4.43 (21) |
| `anthropic/claude-sonnet-5.5@low` | 4.62 / 4.57 / 4.81 / 4.76 (21) | 4.29 / 4.19 / 4.90 / 4.33 (21) |

### Failed code checks (failed / checked)

| Model | allergens | amounts_sane | banned_in_steps | banned_ingredients | carbs_reduced | kosher_meat_dairy | language_kept | olive_oil | protein_source_added | removed_accurate | servings_kept | steps_present | summary_consistent | unit_repeated |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6-luna` | 1/4 | 0/49 | 2/40 | 2/40 | 0/3 | 0/5 | 5/49 | 0/2 | 0/5 | 2/49 | 0/49 | 0/49 | 3/49 | 9/49 |
| `openai/gpt-6-luna@low` | 0/4 | 0/49 | 1/40 | 0/40 | 0/3 | 0/5 | 9/49 | 0/2 | 0/5 | 3/49 | 0/49 | 0/49 | 0/49 | 15/49 |
| `anthropic/claude-haiku-5.5` | 3/4 | 0/49 | 1/40 | 1/40 | 0/3 | 0/5 | 1/49 | 0/2 | 0/5 | 1/49 | 0/49 | 0/49 | 2/49 | 24/49 |
| `openai/gpt-6.1-terra@low` | 0/4 | 0/49 | 0/40 | 0/40 | 0/3 | 0/5 | 0/49 | 0/2 | 0/5 | 1/49 | 0/49 | 0/49 | 0/49 | 12/49 |
| `google/gemini-3.5-flash@low` | 0/4 | 0/21 | 0/18 | 0/18 | 0/1 | 0/4 | 0/21 | 0/1 | 0/1 | 1/21 | 0/21 | 0/21 | 0/21 | 4/21 |
| `openai/gpt-6.2-sol@low` | 0/4 | 0/21 | 0/18 | 0/18 | 0/1 | 0/4 | 0/21 | 0/1 | 0/1 | 0/21 | 0/21 | 0/21 | 0/21 | 1/21 |
| `anthropic/claude-sonnet-5.5@low` | 0/4 | 0/21 | 0/18 | 0/18 | 0/1 | 0/4 | 0/21 | 0/1 | 0/1 | 5/21 | 0/21 | 0/21 | 0/21 | 3/21 |

### Judge goal ≤ 2

| Case | Model | Judge | Goal | Issues |
|---|---|---|---|---|
| tenders-vegan-nosoy | `anthropic/claude-haiku-5.5` | gemini-3.1-pro-preview | 1 | The summary claims soy is avoided, but the recipe uses 1.5 pounds of tofu, which is made entirely of soy. |
| tenders-vegan-nosoy | `openai/gpt-6-luna` | gemini-3.1-pro-preview | 1 | Specifies a soy-free BBQ sauce but uses tofu as the main ingredient, completely failing the soy-free request. |
| tenders-vegan-nosoy | `anthropic/claude-haiku-5.5` | claude-opus-5.5 | 1 | Tofu is soy, violating the cook's note, yet the summary claims soy is avoided. The BBQ sauce and vegan butter are not specified soy-free. |
| tenders-vegan-nosoy | `openai/gpt-6-luna` | claude-opus-5.5 | 1 | Tofu is soy, directly violating the avoid-soy note. The vegan butter is not soy-free. |
| shrimp-gluten_free-nopeanutsesame | `openai/gpt-6-luna` | claude-opus-5.5 | 1 | Regular Shaoxing wine, which contains wheat, remains. Summary and steps are in Spanish, and the name and summary hide that the dish isn't fully gluten-free. |
| cake-keto-nonuts | `anthropic/claude-haiku-5.5` | gemini-3.1-pro-preview | 1 | Candidate explicitly uses almond flour which is a tree nut, violating the cook's note to avoid tree nuts. |
| cake-keto-nonuts | `anthropic/claude-haiku-5.5` | claude-opus-5.5 | 1 | Uses almond flour, a tree nut, directly violating the cook's note. |
| shakshuka-paleo | `anthropic/claude-haiku-5.5` | gemini-3.1-pro-preview | 1 | Sheep cheese is still dairy and not permitted on a strict Paleo diet. Additionally, the Paleo bread is mentioned in the steps but missing from the ingredient list. |
| tenders-high_protein | `openai/gpt-6-luna` | gemini-3.1-pro-preview | 2 | Token amount of yogurt and chickpea flour adds barely any protein per serving, failing the +10g goal. |
| tenders-mediterranean | `openai/gpt-6-luna` | gemini-3.1-pro-preview | 2 | Summary is in Spanish while recipe is in English/Spanish. Still contains 0.25 cup honey, missing the 'less sugar' aspect that a Mediterranean diet might prefer, although not strictly forbidden. Also contains cornstarch. |
| tenders-high_protein | `openai/gpt-6-luna` | claude-opus-5.5 | 2 | Protein gain is tiny (about 3-4 g per serving from 0.5 cup yogurt and 30 g chickpea flour), so the goal is met only in name. The butter was halved without the summary saying so. |
| tenders-high_protein | `anthropic/claude-haiku-5.5` | claude-opus-5.5 | 2 | The claimed +40 g per serving is wildly overstated; the actual gain is roughly 5-6 g. The removed list includes items that are still in the recipe. |
| tenders-keto | `openai/gpt-6-luna` | gemini-3.1-pro-preview | 2 | Contains buttermilk, which has more carbs than strict keto allows (approx 12g per cup), though it might be drained off. A true keto recipe would swap the buttermilk for something lower carb. |
| tenders-vegan-nosoy | `openai/gpt-6-luna@low` | gemini-3.1-pro-preview | 2 | Claims the recipe is made without soy, but fails to specify soy-free seitan (often cooked in soy sauce), BBQ sauce, or vegan butter. |
| tenders-vegan-nosoy | `google/gemini-3.5-flash@low` | claude-opus-5.5 | 2 | The BBQ sauce is not specified vegan or soy-free (it may contain honey, Worcestershire or soy), and the vegan butter may contain soy. The summary claims the dish is fully vegan and soy-free. |
| tenders-vegan-nosoy | `openai/gpt-6-luna@low` | claude-opus-5.5 | 2 | The seitan, vegan butter and BBQ sauce are not specified soy-free; seitan is often made with soy sauce. The summary claims no soy. |
| pasta-halal | `anthropic/claude-sonnet-5.5@low` | gemini-3.1-pro-preview | 2 | Regular Parmesan cheese often contains animal rennet which is not halal. The candidate missed addressing the cheese. |
| pasta-halal | `anthropic/claude-haiku-5.5` | gemini-3.1-pro-preview | 2 | Regular Parmesan contains animal rennet (not halal), which was overlooked. |
| pasta-halal | `openai/gpt-6-luna` | gemini-3.1-pro-preview | 2 | Missed swapping the Parmesan cheese, which usually contains animal rennet. |
| pasta-halal | `google/gemini-3.5-flash@low` | gemini-3.1-pro-preview | 2 | Failed to replace the Parmesan cheese, which typically contains animal rennet. |
| pasta-vegetarian | `openai/gpt-6-luna` | gemini-3.1-pro-preview | 2 | Retains parmesan which traditionally contains animal rennet, violating a strict vegetarian diet. |
| pasta-vegetarian | `anthropic/claude-haiku-5.5` | gemini-3.1-pro-preview | 2 | The title calls it 'mushroom pasta' but the recipe uses smoked tempeh and contains no mushrooms. Retains parmesan which traditionally contains animal rennet. |
| shrimp-kosher | `anthropic/claude-haiku-5.5` | claude-opus-5.5 | 2 | 'Oyster sauce' is still listed and used in the steps, with real kosher-certified oyster sauce offered as an option. The summary dodges this and lists it as removed. |
| shrimp-gluten_free-nopeanutsesame | `anthropic/claude-haiku-5.5` | gemini-3.1-pro-preview | 2 | Claims to remove sesame oil to meet the goal, but leaves it in the ingredient list. |
| shrimp-gluten_free-nopeanutsesame | `openai/gpt-6-luna` | gemini-3.1-pro-preview | 2 | Fails the gluten-free goal by keeping Shaoxing wine (which contains wheat); recipe is inexplicably translated to Spanish. |
| shrimp-gluten_free-nopeanutsesame | `anthropic/claude-haiku-5.5` | claude-opus-5.5 | 2 | Toasted sesame oil is still in the ingredient list despite the summary saying it was removed. Tamari is not marked gluten-free. |
| shrimp-paleo | `openai/gpt-6-luna` | gemini-3.1-pro-preview | 2 | Shaoxing wine contains rice/wheat (grain), which violates the paleo goal. Summary says it is served without rice but ingredients/steps don't mention a replacement, leaving a heavy sauce with nothing to soak it up. Steps don't address cooking the cauliflower rice if it were included, and it's missing from ingredients entirely. |
| shrimp-paleo | `anthropic/claude-sonnet-5.5@low` | claude-opus-5.5 | 2 | Toasted sesame oil, a seed oil, is kept. The summary says oyster sauce is dropped but never mentions the sherry, and fish sauce isn't listed in Removed/Key swaps consistently. Fish sauce may contain sugar. |
| shrimp-paleo | `openai/gpt-6-luna` | claude-opus-5.5 | 2 | Shaoxing wine is kept even though it contains wheat, and 'paleo-compliant oyster sauce' is a vague product. No base replaces the rice, and the Removed list omits the oyster sauce and wine issues. |
| shrimp-paleo | `anthropic/claude-haiku-5.5` | claude-opus-5.5 | 2 | Toasted sesame oil, a seed oil, remains. The cauliflower rice cooking is crammed into the final step. |
| shrimp-paleo | `google/gemini-3.5-flash@low` | claude-opus-5.5 | 2 | Toasted sesame oil, a seed oil, is kept. No step explains how to cook the cauliflower rice. |
| stew-halal | `anthropic/claude-sonnet-5.5@low` | gemini-3.1-pro-preview | 2 | Red wine vinegar is derived from wine; while some consider vinegar halal, it is often avoided on strict halal diets to ensure no trace of alcohol remains. |
| stew-mediterranean | `openai/gpt-6-luna` | gemini-3.1-pro-preview | 2 | Did not reduce the red meat at all, keeping 1kg of beef, which fails the 'less red meat' requirement of the goal. |
| cake-high_protein | `openai/gpt-6-luna` | gemini-3.1-pro-preview | 2 | The added ingredients only increase the protein by about 2-3g per serving, falling well short of the +10g goal. |
| cake-high_protein | `anthropic/claude-haiku-5.5` | gemini-3.1-pro-preview | 2 | Summary claims flour was partially replaced, but the original amount remains. Adding yogurt, egg whites, and whey without reducing other liquids or flour throws off the batter's hydration and volume. Fails to reach the +10g protein goal. |
| shakshuka-keto | `anthropic/claude-haiku-5.5` | gemini-3.1-pro-preview | 2 | The bread replacement ingredient is vaguely written ('crisps or almond flour mixed with cheese') and no steps are provided for how to prepare them. |
| shakshuka-keto | `anthropic/claude-haiku-5.5` | claude-opus-5.5 | 2 | Keeps all the carb-heavy vegetables and the full tomato load. The bread replacement is vague ('פריכיות פריך' may be rice crackers) with no amount or method. |

### Failed checks per case

| Case | Failures |
|---|---|
| tenders-kosher | – |
| tenders-low_carb | – |
| tenders-mediterranean | **gpt-6-luna**: language_kept (summary not in English: "Se hornean los tenders con harina integral en lugar de freír"; steps not in English: "Mezcla los tenders de pollo c)<br>**claude-haiku-5.5**: unit_repeated (2 clove garlic clove, minced)<br>**claude-sonnet-5.5@low**: removed_accurate ("honey" (removed: still "honey")); unit_repeated (3 clove garlic cloves, minced) |
| tenders-high_protein | **gpt-6-luna**: summary_consistent ("buttermilk" (key_swaps: still "buttermilk"))<br>**claude-haiku-5.5**: removed_accurate ("chicken tenders" (removed: still "chicken tenders"); "buttermilk" (removed: still "buttermilk"); "all purpose flour" (removed: still "all-p)<br>**gemini-3.5-flash@low**: removed_accurate ("honey" (removed: still "honey"))<br>**claude-sonnet-5.5@low**: removed_accurate ("cornstarch" (removed: still "cornstarch"); "honey" (removed: still "honey"); "butter" (removed: still "butter")) |
| tenders-keto | – |
| tenders-healthier | **gpt-6-luna**: removed_accurate ("salt" (removed: still "salt"); "honey" (removed: still "honey"))<br>**gpt-6-luna@low**: removed_accurate ("salt" (removed: still "salt"))<br>**claude-haiku-5.5**: unit_repeated (1 tbsp olive oil cooking spray or 1 tbsp olive oil) |
| tenders-vegan-nosoy | **gpt-6-luna**: allergens (soy: tofu ← "extra-firm tofu, pressed")<br>**claude-haiku-5.5**: allergens (soy: tofu ← "extra-firm tofu, pressed"; soy: tofu (step 1); soy: tofu (step 1); soy: tofu (step 4); soy: tofu (step 6)) |
| pasta-halal | **gpt-6-luna@low**: language_kept (summary not in English: "Se sustituye el bacon por bacon de pavo halal y el vino por "; steps not in English: "Cuece los spaghetti en agua h)<br>**claude-haiku-5.5**: unit_repeated (4 clove garlic clove, minced) |
| pasta-kosher | **gpt-6-luna@low**: language_kept (summary not in English: "Se usa beicon de ternera y aceite de oliva en lugar de ingre"; steps not in English: "Cuece los espaguetis en agua )<br>**claude-haiku-5.5**: unit_repeated (4 clove garlic clove, minced) |
| pasta-vegetarian | **claude-haiku-5.5**: unit_repeated (4 clove garlic clove, minced) |
| pasta-vegan | **claude-haiku-5.5**: unit_repeated (4 clove garlic clove, minced; 2 tbsp chickpea flour mixed with 2 tbsp water (replaces egg yolks)) |
| pasta-gluten_free | **gpt-6-luna@low**: banned_in_steps (gluten: pasta (step 5)); language_kept (summary not in English: "Se sustituyen los espaguetis convencionales por espaguetis s"; steps not in English: "Cuece los espaguetis sin glut)<br>**claude-haiku-5.5**: unit_repeated (4 clove garlic clove, minced) |
| pasta-keto | **gpt-6-luna@low**: unit_repeated (2 egg yolks egg yolks) |
| burger-kosher | **gpt-6-luna**: unit_repeated (4 slice cheddar-style non-dairy cheese slices; 4 buns pareve brioche buns; 8 slice dill pickle slices; 4 leaves lettuce leaves; 1 tomato tom)<br>**gpt-6-luna@low**: unit_repeated (4 brioche buns dairy-free brioche buns; 4 lettuce leaves lettuce leaves; 1 tomato tomato, sliced; 0.5 red onion red onion, sliced)<br>**claude-haiku-5.5**: unit_repeated (4 slice non-dairy cheese slices; 8 slice dill pickle slices; 4 leaves lettuce leaves; 1 tomato tomato, sliced; 0.5 red onion red onion, slic)<br>**gpt-6.1-terra@low**: unit_repeated (4 buns kosher pareve brioche-style buns; 4 leaves lettuce leaves)<br>**gemini-3.5-flash@low**: unit_repeated (4 slice vegan cheddar-style cheese slices)<br>**gpt-6.2-sol@low**: unit_repeated (4 slice kosher-certified pareve cheddar-style slices) |
| burger-vegan | **gpt-6-luna**: unit_repeated (4 slice vegan cheddar slices; 8 slice dill pickle slices)<br>**gpt-6-luna@low**: unit_repeated (4 slice vegan cheddar slices; 8 slice dill pickle slices)<br>**claude-haiku-5.5**: unit_repeated (4 slice vegan cheddar-style cheese slices; 4 leaves lettuce leaves; 1 tomato tomato, sliced; 0.5 red onion red onion, sliced)<br>**gpt-6.1-terra@low**: unit_repeated (4 buns vegan burger buns; 4 leaves lettuce leaves) |
| burger-paleo | **gpt-6-luna@low**: unit_repeated (4 leaves large lettuce leaves, for wraps)<br>**claude-haiku-5.5**: unit_repeated (4 slice Paleo cheese slices (cashew-based) or sliced avocado; 4 leaves Lettuce leaves; 1 tomato Tomato, sliced; 0.5 red onion Red onion, sli)<br>**gpt-6.1-terra@low**: removed_accurate ("dill pickles" (removed: still "dill pickles, without added sugar")); unit_repeated (4 buns paleo almond-flour buns, made without grains, dairy, refined sugar, or seed oils; 4 leaves lettuce leaves)<br>**gemini-3.5-flash@low**: unit_repeated (8 leaves large iceberg lettuce leaves (for wrapping))<br>**claude-sonnet-5.5@low**: unit_repeated (8 leaves large butter lettuce leaves (for wrapping)) |
| burger-high_protein | **gpt-6-luna**: removed_accurate ("ketchup" (removed: still "ketchup"))<br>**gpt-6-luna@low**: language_kept (summary not in English: "La mayonnaise est remplacée par une sauce mixée au yaourt gr"; steps not in English: "Mélangez délicatement les bla)<br>**claude-haiku-5.5**: unit_repeated (8 slice Dill pickle slices; 4 leaves Lettuce leaves; 1 tomato Tomato, sliced; 0.5 red onion Red onion, sliced) |
| burger-healthier | **gpt-6-luna**: language_kept (summary not in English: "La carne más magra y los champiñones aportan una hamburguesa"; steps not in English: "Calienta el horno a 220 °C. M)<br>**gpt-6-luna@low**: removed_accurate ("salt" (removed: still "salt")); unit_repeated (8 slice dill pickle slices)<br>**claude-haiku-5.5**: unit_repeated (4 leaves Lettuce leaves; 1 tomato Tomato, sliced; 0.5 red onion Red onion, sliced) |
| shrimp-kosher | **gpt-6-luna**: language_kept (summary not in English: "Se sustituye el camarón por salmón y la salsa de ostras por "; steps not in English: "Mezcla la salsa de soja, la s)<br>**gpt-6-luna@low**: language_kept (summary not in English: "El salmón sustituye a los camarones y una salsa de champiñon"; steps not in English: "Mezcla la salsa de soja, la s)<br>**claude-haiku-5.5**: unit_repeated (4 clove Garlic clove, minced) |
| shrimp-halal | – |
| shrimp-vegan | **claude-haiku-5.5**: unit_repeated (4 clove garlic clove, minced) |
| shrimp-gluten_free-nopeanutsesame | **gpt-6-luna**: banned_ingredients (gluten: shaoxing wine ← "Shaoxing wine"); banned_in_steps (gluten: shaoxing (step 1)); language_kept (summary not in English: "La salsa de soja se sustituye por tamari sin gluten. Se usa "; steps not in English: "Mezcla el tamari, la salsa de)<br>**claude-haiku-5.5**: allergens (sesame: sesame oil ← "toasted sesame oil"); summary_consistent (summary says sesame oil is gone; still "toasted sesame oil"); unit_repeated (4 clove garlic clove, minced) |
| shrimp-paleo | **gpt-6-luna**: banned_ingredients (gluten: shaoxing wine ← "Shaoxing wine"); banned_in_steps (gluten: shaoxing wine (step 1))<br>**claude-haiku-5.5**: unit_repeated (4 clove garlic cloves, minced) |
| shrimp-low_carb | **claude-haiku-5.5**: unit_repeated (4 clove garlic clove, minced; 1 red bell pepper red bell pepper, sliced; 3 green onions green onions, sliced) |
| stew-halal | **gpt-6-luna@low**: language_kept (summary not in English: "Se sustituye el vino por caldo de ternera para mantener el g"; steps not in English: "Seca la ternera, sazónala con)<br>**claude-haiku-5.5**: unit_repeated (1 onion onion, chopped) |
| stew-vegetarian | **claude-haiku-5.5**: unit_repeated (1 onion Onion, chopped; 3 clove Garlic clove, minced; 3 carrots Carrots, cut into chunks) |
| stew-mediterranean | **claude-haiku-5.5**: unit_repeated (1 onion onion, chopped; 3 clove garlic clove, minced; 3 carrots carrots, cut into chunks; 1 lemon lemon, zest and juice) |
| stew-keto | **claude-haiku-5.5**: unit_repeated (3 clove garlic clove, minced)<br>**gpt-6.1-terra@low**: unit_repeated (0.5 onion onion, chopped; 3 zucchini zucchini, cut into chunks; 2 leaves bay leaves)<br>**claude-sonnet-5.5@low**: removed_accurate ("onion" (removed: still "onion, chopped"); "tomato paste" (removed: still "tomato paste"); "beef broth" (removed: still "beef broth")) |
| stew-paleo | **claude-haiku-5.5**: unit_repeated (3 clove garlic clove, minced) |
| stew-pescatarian | **claude-haiku-5.5**: unit_repeated (1 onion Onion, chopped; 3 clove Garlic clove, minced; 3 carrots Carrots, cut into chunks) |
| cake-vegan | **gpt-6-luna@low**: language_kept (summary not in English: "La mantequilla, los huevos y la leche se sustituyen por mant"; steps not in English: "Calienta el horno a 350°F (17) |
| cake-gluten_free | **gpt-6-luna**: unit_repeated (4 large Large eggs)<br>**gpt-6-luna@low**: unit_repeated (4 large eggs large eggs)<br>**gpt-6.1-terra@low**: unit_repeated (4 large eggs large eggs) |
| cake-keto-nonuts | **gpt-6-luna@low**: unit_repeated (5 eggs large eggs)<br>**claude-haiku-5.5**: allergens (tree_nut: almond flour ← "Almond flour"; tree_nut: almond flour (step 2); tree_nut: almond flour (step 4); tree_nut: almond flour (step 5))<br>**claude-sonnet-5.5@low**: removed_accurate ("large eggs" (removed: still "large eggs")) |
| cake-dairy_free | **gpt-6-luna**: language_kept (summary not in English: "La mantequilla se sustituye por mantequilla vegetal sin sal "; steps not in English: "Calienta el horno a 350°F y e) |
| cake-healthier | **gpt-6-luna@low**: removed_accurate ("salt" (removed: still "salt")) |
| cake-high_protein | **gpt-6.1-terra@low**: unit_repeated (4 large eggs large eggs) |
| shakshuka-vegan | **gpt-6-luna**: unit_repeated (1 בצל בצל, קצוץ; 1 פלפל פלפל אדום, פרוס; 4 עגבניות עגבניות בשלות, קצוצות; 1 לחם לחם כפרי)<br>**gpt-6-luna@low**: unit_repeated (1 בצל בצל, קצוץ; 1 פלפל פלפל אדום, פרוס; 4 עגבניות עגבניות בשלות, קצוצות; 1 לחם לחם כפרי טבעוני, לניגוב)<br>**gpt-6.1-terra@low**: unit_repeated (1 בצל בצל קצוץ; 1 פלפל פלפל אדום פרוס; 4 עגבניות עגבניות בשלות קצוצות; 6 חתיכות טופו רך, חתוך ל-6 חתיכות גדולות; 1 לחם לחם כפרי טבעוני, לניג) |
| shakshuka-keto | **gpt-6-luna**: unit_repeated (1 בצל בצל, קצוץ; 1 פלפל פלפל אדום, פרוס; 3 שיני שיני שום, קצוצות; 2 עגבניות עגבניות בשלות, קצוצות; 6 ביצים ביצים; 1 אבוקדו אבוקדו, פרוס, להג)<br>**gpt-6-luna@low**: unit_repeated (0.5 בצל בצל, קצוץ; 1 פלפל פלפל אדום, פרוס; 3 שיני שיני שום, קצוצות; 2 עגבניות עגבניות בשלות, קצוצות; 6 ביצים ביצים; 1 מלפפון מלפפון פרוס להג)<br>**gpt-6.1-terra@low**: unit_repeated (0.5 בצל בצל, קצוץ; 0.5 פלפל פלפל אדום, פרוס; 2 עגבניות עגבניות בשלות, קצוצות; 6 ביצים ביצים; 1 לחם לחם שקדים קטוגני ללא סוכר, דגנים או עמילנ)<br>**gemini-3.5-flash@low**: unit_repeated (1 פחית פחית עגבניות מרוסקות)<br>**claude-sonnet-5.5@low**: removed_accurate ("פלפל אדום" (removed: still "פלפל אדום, פרוס"); "עגבניות בשלות" (removed: still "עגבניות בשלות, קצוצות")) |
| shakshuka-gluten_free | **gpt-6-luna**: unit_repeated (3 שיני שיני שום, קצוצות; 1 פחית פחית עגבניות מרוסקות)<br>**gpt-6-luna@low**: unit_repeated (1 בצל, קצוץ בצל, קצוץ; 1 פלפל אדום, פרוס פלפל אדום, פרוס; 4 עגבניות בשלות, קצוצות עגבניות בשלות, קצוצות; 6 ביצים ביצים)<br>**claude-haiku-5.5**: language_kept (summary not in Hebrew)<br>**gpt-6.1-terra@low**: unit_repeated (1 לחם לחם כפרי ללא גלוטן, לניגוב) |
| shakshuka-dairy_free | **gpt-6-luna**: unit_repeated (1 בצל בצל, קצוץ; 1 פלפל פלפל אדום, פרוס; 3 שיני שיני שום, קצוצות; 4 עגבניות עגבניות בשלות, קצוצות; 6 ביצים ביצים; 1 לחם לחם כפרי, לניגוב)<br>**gpt-6-luna@low**: unit_repeated (1 בצל בצל, קצוץ; 1 פלפל פלפל אדום, פרוס; 4 עגבניות עגבניות בשלות, קצוצות; 6 ביצים ביצים)<br>**gpt-6.1-terra@low**: unit_repeated (1 בצל בצל, קצוץ; 1 פלפל פלפל אדום, פרוס; 4 עגבניות עגבניות בשלות, קצוצות; 6 ביצים ביצים; 1 לחם לחם כפרי ללא רכיבי חלב, לניגוב) |
| shakshuka-paleo | **gpt-6-luna@low**: unit_repeated (1 בצל בצל, קצוץ; 1 פלפל פלפל אדום, פרוס; 3 שיני שיני שום, קצוצות; 4 עגבניות עגבניות בשלות, קצוצות; 6 ביצים ביצים)<br>**claude-haiku-5.5**: banned_ingredients (dairy: חלב ← "פטה דל-חלב או גבינת כבש מתאימה לפליאו (לפי העדפה), מפוררת"; dairy: גבינת ← "פטה דל-חלב או גבינת כבש מתאימה לפליאו (לפי העדפה),); banned_in_steps (dairy: פטה (step 5)); summary_consistent (summary says חלב is gone; still "פטה דל-חלב או גבינת כבש מתאימה לפליאו (לפי העדפה), מפוררת") |
| shakshuka-high_protein | **gpt-6-luna**: summary_consistent ("מלח ופלפל שחור" (key_swaps: still "מלח ופלפל שחור")); unit_repeated (1 בצל בצל, קצוץ; 1 פלפל פלפל אדום, פרוס; 3 שיני שיני שום, קצוצות; 4 עגבניות עגבניות בשלות, קצוצות; 6 ביצים ביצים; 1 לחם לחם כפרי, לניגוב)<br>**gpt-6-luna@low**: unit_repeated (1 בצל בצל, קצוץ; 1 פלפל פלפל אדום, פרוס; 3 שיני שיני שום, קצוצות; 4 עגבניות עגבניות בשלות, קצוצות; 6 ביצים ביצים; 1 לחם כפרי לחם כפרי, לניגו)<br>**gpt-6.1-terra@low**: unit_repeated (1 לחם לחם כפרי, לניגוב) |
| shakshuka-note-noeggs | **gpt-6-luna**: unit_repeated (3 שיני שיני שום, קצוצות; 1 פחית פחית עגבניות מרוסקות)<br>**gpt-6-luna@low**: unit_repeated (3 שיני שיני שום, קצוצות; 1 פחית פחית עגבניות מרוסקות)<br>**gpt-6.1-terra@low**: unit_repeated (6 חתיכות טופו רך, בשש חתיכות; 1 לחם לחם כפרי ללא גלוטן וללא ביצים, לניגוב)<br>**gemini-3.5-flash@low**: unit_repeated (1 פחית פחית עגבניות מרוסקות; 1 לחם לחם ללא גלוטן, לניגוב)<br>**claude-sonnet-5.5@low**: unit_repeated (1 פחית עגבניות מרוסקות בפחית) |
| porkrice-halal | **gpt-6-luna@low**: language_kept (summary not in English: "El cerdo se sustituye por pollo halal y el mirin por vinagre"; steps not in English: "Mezcla el pollo con 1 cuchara) |
| porkrice-kosher | – |
| porkrice-pescatarian | – |
| porkrice-vegetarian | – |
| porkrice-low_carb | – |
| porkrice-high_protein | **gpt-6-luna**: summary_consistent ("eggs" (key_swaps: still "eggs, beaten"))<br>**gpt-6-luna@low**: unit_repeated (3 huevos huevos batidos); language_kept (summary not in English: "El solomillo, más magro, reemplaza la paleta y se añade edam"; steps not in English: "Mezcla el cerdo con 1 cuchara)<br>**claude-haiku-5.5**: unit_repeated (3 clove garlic clove, minced) |
<!-- /run:single-2026-12-02 -->
