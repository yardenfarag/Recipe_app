# ADR 035: Ask a few questions before guessing a recipe from a photo

**Status:** Proposed
**Date:** 2026-11-22
**Deciders:** Harel (proposed), Yarden (product)

## Context

In Guess mode (`invent-recipe`), the content gate names one dish (`dish_guess`) and `inventRecipe.ts` writes a recipe from it. When a photo is ambiguous, the model commits to the wrong dish (a fish fillet read as chicken), and the user pays a credit for a confident, wrong recipe.

The gate runs before the credit is reserved, so asking at that point costs nothing and needs no refund if the user walks away.

The grilling session, with every reason in plain English, is `docs/grilling/PIN-64-ask-before-guessing.md` (PIN-64).

## Decision

- **When to ask.** The gate also returns a `confidence` and its top 2–3 candidate dishes. `invent-recipe` asks only when the confidence is below a threshold **and** the candidates would make clearly different recipes (protein, cooking method, sweet vs savoury, cuisine). At most 3 questions; chips come from the candidates, plus "Other" (free text) and "Just guess".
- **Photos only in v1.** Only `platform === 'photo'` can ask. Links keep today's behaviour.
- **One question per screen**, with progress ("1 of 2") and "Just guess" on every step. "Just guess" skips the rest and keeps the answers already given; skipping everything gives today's result.
- **The user wins.** Answers are hard facts in the recipe prompt and override the photo.
- **Only apps that ask for it.** The server returns `needs_clarification` only when the request carries `can_clarify: true`. Phones already in the field know only `full | partial | failed | coming_soon`, and merging deploys the backend at once, so without the flag they would break on the first unclear photo. Without it, the server guesses as today.
- **Stateless round trip.** The first call returns `needs_clarification` with the questions and `dish_guess`, and holds no credit. The second call sends the same photo, the same `request_id`, `already_gated: true`, the first call's `dish_guess` (for the response, so the app's banner keeps it) and `clarifications: [{ question, answer }]`, then runs the normal reserve → finalize or refund flow. `request_id` is used only to reserve the credit in `invent-recipe`, so reusing it is safe, and one photo is one credit.
- **Both photo paths ask.** A photo that arrives through Extract's "Guess instead?" offer (`already_gated: true`) is checked again with questions on, unless its questions are done. If that re-check is limited, fails, or calls the photo non-food, it guesses as before. On a photo's first check, a failed check with questions is run again as the plain food check, so asking never fails a photo that was guessed before. The second call's `clarification: { answers, skipped }` marks the questions as done, so "Just guess" never asks again.
- **Where the answers go.** The photo recipe writer (`inventRecipeFromImage` in `_shared/recipes/inventRecipe.ts`) identifies the dish from the photo itself and never receives the gate's guess. The answers go into its prompt. With no answers, its prompt is exactly today's.
- **The gate stays the same for everyone else.** `extract-recipe` and `eval/run.ts` also call the content gate. The extra fields are behind an opt-in `clarify: { language }` option on `classifyContent` / `runContentGate`; without it the prompt, schema and token limit are exactly as before (a test checks this), so the existing gate-route eval needs no rerun. Only Guess with a photo passes it.
- **Untrusted answers.** The server caps `clarifications` (3 pairs, question about 80 and answer about 60 characters), drops invalid items instead of throwing, and quotes them in the prompt as data, never as instructions. The sanitizer lives in `shared/` so both apps and the server agree.
- **Threshold from an eval.** `eval/clarify.ts` with 20 unclear and 21 clear labelled photos tried 0.5–0.8 and kept the value with the most right dishes while clear photos ask 10% of the time or less. The threshold is `CLARIFY_CONFIDENCE_THRESHOLD = 0.8` in `contentGate.ts`.
- **The same model asks.** The clarify check uses the `content_gate` task kind and its model, Inkling 2 Mini. There is no separate task kind. See "The clarify check's model" below. Since 8 Dec 2026 the `content_gate` model is Mistral Small again (Inkling wrongly rejected food posts in production), and Mistral almost never asks. Before an app sends `can_clarify: true`, give the clarify check its own task kind and model.
- **Logging.** `ai_usage_events` metadata records `confidence`, `candidates`, `asked`, `question_count` on the gate, and `answered_count`, `skipped`, `used_other` on the second call. A failed check with questions that falls back to the plain one is logged as an `error` with `clarify_fallback: true`. When a re-check only to ask calls the photo non-food and the user is charged for a recipe anyway, the gate is logged as `overridden`, not `rejected`, with `kind: 'unrelated'` kept in the metadata.

## Consequences

- No migration and no new table. Old app builds never send `can_clarify`, so they never see `needs_clarification` and keep working.
- The backend can merge first: no app sends `can_clarify` until its question sheet ships.
- The gate prompt and schema gain an opt-in part, so `eval/clarify.ts` runs before merge. Merging redeploys every function that imports `contentGate.ts`; their behaviour is unchanged without the option.
- The app could send made-up question text. It only steers the user's own recipe, and the caps and quoting stop it from steering the model.
- Both apps need a question sheet: the phone app (`src/`, also the old Expo web app) and the new web app (`web/`). Shared logic goes in `shared/`.

## Follow-up (separate ticket)

**Kosher and halal.** Pinch has no kosher or halal diet, and Guess doesn't read the kitchen profile. Without questions, the local test's schnitzel came back as pork every time, in Hebrew too. Questions help when the gate is unsure, but not when it is confidently wrong, and not with kosher's meat-and-dairy rule. A separate ticket adds kosher and halal to the kitchen profile, makes Guess and other recipe writing respect them, and leaves forbidden options out of the chips.

## The clarify check's model

Decided by Yarden on 2026-12-06 from one English run of `eval/clarify.ts` (`eval/results/clarify.md`). Without questions, the right dish came back for 15 of the 20 unclear photos.

| Model and threshold | Clear photos asked | Unclear photos asked | Right dish, unclear | Gate $ per photo | Gate time (median) |
|---|---|---|---|---|---|
| Inkling 2 Mini at 0.7 | 0/21 | 3/20 | 15/20 | $0.00011 | 1.8 s |
| **Inkling 2 Mini at 0.8** | 1/21 (5%) | 7/20 | **17/20** | $0.00011 | 1.8 s |
| Claude Sonnet 5.5 (low) at 0.6 | 0/21 | 6/20 | 17/20 | $0.0064 | 2.9 s |

At 0.8, Inkling 2 Mini gets as many dishes right as Sonnet's best setting, at about 1/58 of the cost and about a second faster. So the clarify check stays on the current `content_gate` model, at 0.8.

Sonnet's questions were better: at 0.7, 6 of its 9 questions offered the right answer as a choice, against 1 of 3 for Inkling. Switching to Sonnet is the follow-up if, after launch, the logs (`asked`, `question_count`) or "Just guess" taps show that the questions aren't helping.

**Hebrew is the known risk.** A Hebrew run of the same photos (`eval/results/clarify-he.md`) does not support 0.8 for Inkling 2 Mini: it asks on 4 of 21 clear photos (19%, over the 10% rule), gets no more dishes right than without questions (16/20), and 6 of its 16 questions offered the right answer. Its Hebrew questions are often garbled. Sonnet at 0.6 got 19/20 in Hebrew. Before an app sends `can_clarify: true`, a Hebrew spot check decides whether Hebrew needs another threshold or model.

## Still to settle

- Yarden to confirm both apps are in scope for v1.
