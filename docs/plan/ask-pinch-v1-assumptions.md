# Ask Pinch v1: what we assume to finish the spec

**Status:** Assumed by Harel, 2026-12-18. Yarden may override any line; each one says what that would cost.
**Ticket:** PIN-65 (the wayfinder map). Builds on ADR 045 (reading an ask), PIN-208, PIN-211, PIN-212, PIN-213, PIN-215.
**Next:** `/to-spec` → `/to-tickets` from this file and ADR 045.

The map still had open questions, and several of them were waiting on Yarden. We don't wait any longer: for each one we take the choice that is safest for users and cheapest to undo. Where master moved since ADR 045 was written (pet treats, "made yours", changes that show at once), Ask follows master.

How to read the "To undo" column:
- **Config**: a constant or `TASK_MODELS` line, one PR, no migration.
- **Code**: logic in the function or the apps.
- **Migration**: a database change. We only add nullable columns, so undoing means stop writing them.

## 1. Price and limits

| Assumption | Why | To undo |
|---|---|---|
| **An ask that produces a recipe costs 1 credit.** Refusals, questions, imports and failures cost nothing. | Same as Guess (`invent-recipe`, "same 1-credit charge as Snap") and the brief's "charge once". A search costs ~$0.005 and the whole ask ~$0.05, well under what a credit sells for. Closes PIN-214. | Config |
| **Credits follow reserve → finalize → refund.** Reserve when the reading says `recipe`. Finalize once the recipe is written. Refund if writing fails. A failed drawing does not refund: the recipe still arrives, with the usual placeholder. | Same as every paid function. The recipe is what was paid for. | Code |
| **The `request_id` pays for one recipe.** Retrying the same id never charges twice and never writes a second recipe. | Same rule as `invent-recipe`'s credit scope. | Code |
| **40 reads a day per user**, counted as a new daily action `ask_read` (a clarified ask counts 2). Admins have no cap, as today. | ADR 045. The daily-action list is checked in the database, so this needs a small migration (add the value to the check and to `reserve_daily_ai_usage`). | Migration (expand only) |
| **Asks are 200 characters at most** (500 until 2026-12-20), with a counter from 150. | ADR 045. | Config |
| **A kept recipe costs 1 credit too** (Yarden, 2026-12-20). A plain ask that Pinch already wrote for another cook is given at once. | ADR 045, "The same plain ask is written once". The cook gets the same thing for it, sooner. | Code |
| **You need ≥ 1 credit to start.** This is checked, not held, so someone with 0 credits sees "buy credits" before any model call. | ADR 045. | Code |

## 2. Models and search

| Assumption | Why | To undo |
|---|---|---|
| **Reading: GPT-6 Luna, with Claude Haiku 5.5 as fallback** (new task `ask_read`). | PIN-212: 42 and 43 of 48 right, under $0.0002 an ask. | Config |
| **Writing: GPT-6.1 Sol, with Luna as fallback** (a new task `ask_write` that starts with the same models as `invent_text`). | It is what `invent_text` uses on master today, and the demo wrote good recipes with it. Its own task kind lets us change it later without touching Guess. No writer bake-off in v1. | Config |
| **The writer is checked on 10 asks (5 EN, 5 HE)** with `eval/cli.ts ask-write`, read by hand against `mustHold` in `eval/cases/ask.json`. About $0.20 a run. Results: `eval/results/ask-write.md`. | Cheaper than the $20 bake-off, and it catches a broken prompt or a too-short timeout (it found one). | — |
| **Search: Brave**, one query in the ask's own language (`search_lang`), written by the reading. | PIN-215: 0.7 s, $0.005, 4.3 Israeli sites in the Hebrew top 5. | Config |
| **Search never fails an ask.** No key, an error, a timeout or no usable page means the recipe is written without grounding (as `invent_text` writes today), and `grounded: false` is logged. Same price. | A model or network failure must never break a recipe. The recipe is still good, just less anchored. | Code |
| **We read at most 5 pages and use the 3 best-rated** (schema.org `aggregateRating`, then review count). Pages without Recipe data are skipped. | What the demo does (`askSearch.ts`). The windows-1255 fix (PR #215's first commit) is needed for Israeli sites. | Config |
| **The drawing stays the house style** (`recipe_image`, `drawRecipeImage()`), with a dish/drink hint from the brief so drinks don't land in bowls. | PIN-213. | Code |

## 3. Time

| Step | Budget | On timeout |
|---|---|---|
| Reading | 12 s: Luna 4 s, then Haiku | A free error ("try again") |
| Search + pages | 15 s overall, 8 s per page | Write without grounding |
| Writing | 60 s: Sol 45 s, then Luna | Refund and a free error |
| A fix try (pet food, baby food, something the ask leaves out, an allergen) | 30 s, only if the first recipe was done within 55 s of the start | The first recipe and its problem. Only an allergen from the avoid list may stay, with its warning; the rest is refused and refunded |
| Drawing | 20 s, only if under 95 s so far | The recipe opens without its drawing (placeholder); no refund |
| Appliances (next to the drawing) | 10 s a call, at most 2 calls | Saved as "not analysed" |
| **Whole ask** | **about 120 s at worst, server-side**, under the 150 s function limit | The app shows the step checklist from PIN-211 the whole time and waits up to 150 s |

Measured: 50-60 s in the demo. In the writer check (18 Dec 2026) Sol took about 32 s for a long Hebrew recipe, where Hebrew is more tokens a word; at a 30 s limit it fell to Luna on both long Hebrew recipes, so writing got 60 s. No streaming in v1 (PIN-211). To undo: Config.

## 4. What the recipe may be

| Assumption | Why | To undo |
|---|---|---|
| **Dog and cat treats are allowed** and saved with `treat_for` (`dog`, `cat`). This replaces ADR 045's "dogs only" and its `audience` column. | Master added cat treats and `treat_for` on 17 Dec (ADR 044, PIN-243). The database already keeps treats out of the Hub, the meal plan and diets. | Code |
| **A treat is checked against the pet-food lists on the server** (`remixPetFoods.ts`, the copy of `shared/lib/petFoods.ts`). An ingredient on the list makes the writer try once more without it. If it is still there, the ask fails for free. Treats say "a small treat, not a meal; check each ingredient", like the pet remixes. | ADR 044: word lists decide, not a model, and nothing is ever called "safe". | Code |
| **Treats for other animals are refused** for free (rabbits, birds…). | Lists exist only for dogs and cats. | Code |
| **Baby food is allowed, with no new column in v1.** The writer follows ADR 045's age rules (no honey under 1, no added salt, no choking hazards; the under-1 rules when no age is given), gives it no diet labels, and the title says who it is for ("…for babies"). Word lists check an under-1 recipe for honey, popcorn and added salt or sugar (`askChecks.ts`); one that still has them is refused and refunded. | Ask recipes never reach the Hub (below), so a purée can't turn up in a stranger's plan. A baby recipe in your own Library is not a safety risk the way a dog treat with onion in someone's dinner is. A real marker can come later. | Migration later, if needed |
| **Cocktails and alcohol are allowed. Cannabis, harm, non-food, gibberish and instruction-only asks are refused** for free. | ADR 045, unchanged. | — |
| **The eval set follows:** the cat-treat case expects a recipe, and a rabbit-treat case expects a refusal. The production reading got 64 of 64 right on Luna and 63 on Haiku (20 Dec 2026) (`eval/results/ask-read.md`). | ADR 045 requires the rerun. | — |

## 5. Kitchen profile

ADR 045 said the profile shapes an Ask recipe by default. Since then ADR 039 ("made yours") decided that **changing ingredients needs a yes**. Ask follows ADR 039:

- **The avoid list always holds.** Pinch never adds an allergen on its own, hidden ones included ("pad thai" for a peanut allergy leaves out or swaps the peanuts and says so). If the ask asks for one, it is written, and the usual avoid warning shows; naming it to leave it out ("I'm allergic to peanuts") is not asking for it. This is not "changing" a recipe: nothing existed before Pinch wrote it.
- **Diets, always-swaps and tweaks are applied only when the cook has "Make every recipe mine" on.** Otherwise the recipe is written as asked and offers "Make it mine", like any other recipe that doesn't fit.
- **What the ask says wins** in both cases ("chicken soup" from a vegetarian gets chicken).
- **An ask that goes against the settings gets a question first** (since 2026-12-20, ADR 045): "peanut butter cookies" with a peanut allergy, "chicken soup" from a vegetarian. The answer decides.
- **Servings and units are not the writer's job.** The writer uses the servings in the ask, or a normal count for the dish. The app shows the cook's default servings and measures as it does for every recipe (`startingServings.ts`, `convertStepAmounts.ts`).

To undo: Code (one flag in what the writer is told).

## 6. Where it is shown, saved and stored

| Assumption | Why | To undo |
|---|---|---|
| **An Ask recipe is saved with `extraction_source = 'invented'`**, like Guess. | The Hub triggers already skip `invented` (migrations 0030 and 0032), so Ask recipes never become public Hub recipes, with no trigger change. | Code |
| **A new nullable column `recipes.inspired_by jsonb`** holds up to 3 `{site, url}` of the pages we read ourselves. It is set only on Ask recipes, and it is what tells them apart from Guess for the "Asked Pinch" label. | We store what we fetched from the public page, not Brave's result data, which may only be kept briefly. Only the site name and link, nothing copied from the page. The demo kept this in sessionStorage and lost it on save. | Migration (expand only) |
| **The recipe shows "Inspired by popular recipes from" + the site names**, each linking to its page, under the "Asked Pinch" label. With no grounding it says "Written by Pinch for you". | Honest, gives credit to the sites, and needs no permission from Brave. New strings go in all five locale files. | Code |
| **Saving goes through the shared stores** (ADR 037): it shows at once, is put back with a toast if it fails, and updates the phone's saved copy (ADR 036). The save sends only real recipe columns. | The demo's save inserted every field the function returned and failed with PGRST204. | Code |
| **Cook it without saving** opens the unsaved preview, as Guess does today. | Brief, PIN-211. | — |

## 7. Not copying a source

- A page about another dish is left out, and isn't named on the recipe (`sources_left_out` in the log).
- The writer gets the 3 pages' ingredients and steps as **reference data**, and is told to write its own recipe: its own wording and its own order of steps, keeping what the versions agree on (ratios, technique, what reviews praise).
- **A plain code check after writing:** the share of the recipe's 8-word runs in the steps that also appear in any one source. Above 20%, it is logged (`copy_overlap`) and the recipe is still returned. In v1 this is a measurement, not a block. We look at it after the first 2 weeks and decide whether to rewrite or block.
- Ingredient lists are not checked: the same ingredients are normal and not protected text.

To undo: Code (the threshold and the action).

## 8. Privacy

- **Launch gate:** `legal/privacy.html` → "Third parties" names **Brave Search**: it receives the search words made from the ask, never the account, the email or the profile. Ship the policy change in the same release.
- Only the search query goes to Brave, never the raw ask text, the kitchen profile or the user id.
- OpenRouter already appears there, so the model calls need no change.

## 9. What is logged

One `ai_usage_events` row per model call, as every function does, with this metadata on the ask's rows:

`verdict`, `reason`, `questions` (count), `clarified` (bool), `ask_chars` (length), `ask_language`, `app_language`, `search_provider`, `pages_read`, `rated_pages`, `grounded`, `copy_overlap`, `treat_for`, `ms_read`, `ms_search`, `ms_write`, `ms_draw`, `credit` (`finalized` / `refunded` / `none`).

For the statistics, an ask that becomes a recipe also logs its tags (Yarden, 2026-12-20): `dish`, `cuisine`, `kind`, `servings`, `max_minutes`, `answered` (count), `skipped`, and `plain` and `reused` for the kept recipes. Allergies and diets are never logged as tags, and `dish` is empty when the ask leaves something out ("nut-free cookies"). The admin page `/admin/ask` counts them (`admin_ask_stats`), over 90 days at most: after that the details of an ask are deleted.

**The ask text itself is not logged.** It is personal, and the length and verdict are enough to watch quality. When we need examples, we add the eval set, not user data. To undo: Code.

## 10. Languages

- English and Hebrew are the quality bar. Spanish, Russian and Arabic work through the same pipeline (questions and recipe in the app's language, search in the ask's language) **with no separate bar in v1**.
- Before launch: 3 asks in each of es, ru and ar, read by hand for broken output only.
- A real eval for them is a follow-up ticket.

## 11. Rollout

- **One PR, reviewed and merged by Yarden only** (Harel, 2026-12-18). It replaces PRs #179, #180, #181, #215 and #235.
- **It ships dark.** Merging deploys the migration (expand only) and `ask-recipe`, and `ask-recipe` answers `not_enabled` to everyone but admins. The web app shows Ask only to admins, and the phone to nobody. So the order the deploys land in doesn't matter.
- **One switch, three places, the same value** (unset = admins only, `everyone`, or `off`):
  - Supabase secret `ASK_PINCH_ACCESS` on `ask-recipe`: what actually lets an ask through.
  - GitHub variable `ASK_PINCH_ACCESS`: the web build reads it as `NEXT_PUBLIC_ASK_PINCH` (`deploy-web-app.yml`).
  - The phone's `EXPO_PUBLIC_ASK_PINCH` in the app build. Here unset means off, for admins too: Ask is on the web only for now (Yarden, 2026-12-20). `admins` or `everyone` turns it on.
- **Before turning it on for everyone:** the `BRAVE_API_KEY` secret is set, and the privacy policy's Brave line (in this PR) is live.
- Tested on local Supabase. `ask-recipe-demo` from PR #215 is not merged; its charset fix is in this PR.

## 12. The page on the web (2026-12-20)

Ask is a conversation, not a form (`web/components/ask/AskChat.tsx`): a greeting with the box in the middle, then the cook's message, Pinch's questions with tap answers, what Pinch is doing, and why it stopped. One box does everything: while Pinch asks, what is typed there is the answer. An example only fills the box, since a recipe costs a credit. The phone keeps its earlier screen, unseen, until Ask goes there.

## 13. When the cook leaves, or the answer gets lost

- **The recipe never replaces the page a cook went to during the wait.** It is saved, and a toast offers to open it.
- **"Surprise me" keeps the answers already given**, and "Try again" sends them again, so no question is asked twice.
- **"Nothing was charged" is said only when the server said so.** When no answer came back, a credit may have been used: the app says the same ask won't cost a second one, and the server lets it run again for 15 minutes even with no credits left.

## What changes in ADR 045

- Pets: "dogs only" and the `audience` column are replaced by `treat_for` and the pet-food lists (§4).
- Babies: there is no marker column in v1 (§4).
- Profile: diets and swaps follow "Make every recipe mine" (§5).
- These points are edited into ADR 045, so the two documents agree.

## Still for Yarden (not blocking)

These have defaults above. Yarden can change any of them before or after launch:

1. 1 credit per ask (§1).
2. Cat treats allowed (§4).
3. Showing source site names on the recipe (§6).
4. The Brave line in the privacy policy (§8).
