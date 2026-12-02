# PIN-64: Ask a few questions before guessing a recipe

**Ticket:** [PIN-64](https://linear.app/pinch-recipe/issue/PIN-64/ask-up-to-3-quick-questions-before-guessing-a-recipe-when-the-dish-is)
**Started:** 2026-11-22
**Who decides:** Harel, reviewed by Yarden
**Status:** All decisions made (2026-11-22). Written up as [ADR 035](../adr/035-ask-before-guessing.md). This file keeps the reasons.

This file is the plain-English record of what we decided and why. If you forget how the questions work or why we chose something, start here.

---

## The goal

When Snap is in Guess mode and the photo could be more than one dish (a fish fillet that looks like chicken), Pinch asks the user up to 3 short questions before it writes the recipe. Clear photos still get a recipe with no questions. Asking never costs a credit.

---

## How it works today (before this ticket)

| Step | Where | What happens |
|---|---|---|
| 1. Content gate | `runContentGate` in `supabase/functions/_shared/extraction/contentGate.ts`, called from `invent-recipe/index.ts` | One model call returns `kind` (`plated_dish`, `written_recipe`, `mixed`, `unrelated`) and one `dish_guess`. Free, with its own daily limit. |
| 2. Reject non-food | `invent-recipe/index.ts` | `unrelated` returns `not_food` with no charge. |
| 3. Reserve a credit | `reserveSignedInExtract` / `reserveGuestExtraction` | The credit is held. |
| 4. Write the recipe | `_shared/recipes/inventRecipe.ts` | The recipe is written from the single `dish_guess`. |
| 5. Finalize or refund | `finalize…` / `compensate…` | Charged on success, refunded on failure. |

The gate (step 1) runs before the credit is reserved (step 3). That makes the gate the natural place to ask: nothing is held yet, so a user who walks away halfway costs nothing and needs no refund.

---

## Decisions made

### D1. When to ask: low confidence *and* candidates that would make different recipes

The gate returns, besides `dish_guess`:

- a **confidence** for the dish (the model's own rating), and
- its **top 2–3 candidate dishes**.

We ask only when **both** hold: the confidence is below a threshold, **and** the candidates would lead to clearly different recipes (different protein, cooking method, sweet vs savoury, cuisine). The chip options for the questions come from the candidates.

**Why both signals:**

- Models rate themselves too high, so confidence alone is noisy.
- Candidates alone would ask about look-alikes that make the same recipe anyway.
- Requiring both keeps questions rare, which is the ticket's main worry ("most guesses should ask none").
- It's still one gate call, so no extra cost or latency for clear photos.

**Follow-on:** when the client sends the answers back, the second `invent-recipe` call skips the gate (the existing `alreadyGated` path) and passes the answers as hard facts. Otherwise the gate's daily limit would be used twice for one recipe.

The threshold value is still open (see below).

### D2. v1 asks only for photos, not links

Only Guess requests with a photo (`platform === 'photo'`) can ask questions. Links (YouTube, Instagram, TikTok, Pinterest…) keep today's behaviour.

**Why:**

- The fish-vs-chicken problem lives in photos, where the model has only pixels to go on. Links usually come with a title, caption or comments that name the dish.
- Some links never reach the gate (thin social posts via `shouldSkipThinSocialGate`, and `already_gated` fallbacks from `src/app/(tabs)/add.tsx`), so there would be no candidates to build questions from without adding a gate run.
- It matches the ticket's eval (~20 ambiguous photos) and keeps the change small.

**Revisit when:** the logs show wrong guesses on videos.

### D3. One question per screen

Each step shows one question with its chips, an "Other" free-text option and "Just guess", with progress ("1 of 2") at the top. Tapping a chip moves straight on. "Just guess" is visible on every step; it skips the rest and keeps the answers already given.

**Why:** most cases ask 1–2 questions, so this is 1–2 taps. One row of chips fits a phone in LTR and RTL, and it's what the ticket describes.

**Where it's built (assumed, to confirm with Yarden):** Guess from a photo exists in both the phone app (`src/app/(tabs)/add.tsx`, which also runs as the old Expo web app) and the new web app (`web/components/snap/`). The question types, sanitizer and answer request go in `shared/`, and each app gets its own sheet.

### D4. When the answer and the photo disagree, the user wins

Answers go into the recipe prompt as hard facts that override what the model sees in the photo. The user is looking at the real dish; the model was the one that was unsure.

Guards, on the free-text "Other" answer only:

- At most about 60 characters, placed in the prompt as quoted user data, never as instructions (prompt injection).
- No extra model call to check it is food. The recipe prompt already has to produce food, and a recipe made this way costs the normal one credit.

Chip answers come from the model's own candidates, so they are always food and need no guard.

### D5. The app sends everything again; the server stores nothing in between

1. First call: the photo, as today. If the gate decides to ask (D1), `invent-recipe` returns `needs_clarification` with 1–3 questions. No credit is held.
2. Second call: the same photo, the same `request_id`, `already_gated: true`, and `clarifications: [{ question, answer }]` (at most 3). It runs the normal reserve → write → finalize or refund flow.

The server treats everything in `clarifications` as untrusted user data: question about 80 characters and answer about 60 at most, no more than 3 pairs, quoted in the prompt as data. A sanitizer in `shared/` drops invalid items instead of throwing.

**Why:**

- No new table, migration or cleanup of abandoned rows. Production is the only database.
- Works the same for guests and signed-in users.
- Walking away halfway leaves nothing behind and costs nothing.
- Reusing the `request_id` (built from the photo by `inventPhotoRequestKey`) keeps one photo = one credit.

**Trade-off we accept:** the app could send made-up question text. It only steers the user's own recipe, and the caps and quoting stop it from steering the model.

### D6. The threshold comes from an eval, and we log enough to tune it

- **Eval:** `eval/clarify.ts`, scored in code like `eval/appliances.ts` (no judge model). Cases in `eval/cases/clarify.json`: about 20 ambiguous photos and about 20 clear ones, each hand-labelled with the real dish.
- **What it measures:** how often clear photos ask (target 10% or less), how often ambiguous photos ask, and how often the right dish comes out without questions vs with questions answered from the label.
- **The threshold:** start at "ask when confidence < 0.7". Run 0.5 / 0.6 / 0.7 / 0.8 and keep the value with the most right dishes while clear photos ask 10% of the time or less. It is a constant in `contentGate.ts`, so changing it is a PR.
- **Logging (`ai_usage_events` metadata):** the gate logs `confidence`, `candidates`, `asked` and `question_count`. The second call logs `answered_count`, `skipped` and `used_other`.

**Why:** the ticket's main risk is annoying people with questions, so "clear photos ask 10% of the time or less" is the rule that breaks ties. Logging lets us retune from real use.

### D7. Photos from the Extract → "Guess instead?" offer are checked again, to ask

A photo reaches Guess in two ways: Guess mode (the gate runs in `invent-recipe`), or Extract mode, where `extract-recipe`'s gate offers to guess and the app calls Guess with `already_gated: true` (`src/app/(tabs)/add.tsx`, `web/lib/snap/useSnap.ts`). Without a re-check, the second way could never ask.

So for a photo from an app that sends `can_clarify`, `invent-recipe` runs the gate with questions on even when `already_gated`, unless the questions are done. If that re-check hits the daily limit, fails, or calls the photo non-food, it guesses as before, because the food check already passed (`inventKindAfterGate`).

**Why:** one extra cheap gate call (1 of the 40-per-day gate limit) is worth asking on both paths.

**"Done" is explicit.** The second call carries `clarification: { answers, skipped }`. Its presence means answered or skipped, so "Just guess" never loops back into the same questions.

---

## Local test (2026-11-22)

Local Supabase, real model calls, a schnitzel photo (chicken, pork or veal?) and a margherita pizza from Wikimedia Commons:

| Call | Result |
|---|---|
| Schnitzel, `can_clarify` | `needs_clarification`, 0 credits: "Which meat is the breaded cutlet made from? Pork · Chicken · Veal" |
| Same photo, answered "Veal" | "Veal Schnitzel…", 1 credit |
| Pizza, `can_clarify` | No questions, recipe |
| Schnitzel, old app (no `can_clarify`) | No questions, recipe as today |
| Schnitzel, "Just guess" | Gate not run again, recipe as today |
| Schnitzel, `can_clarify`, Hebrew | "ממה עשוי השניצל?" עגל · חזיר · חזה עוף, confidence 0.55, 0 credits |

**Finding:** that run used Claude Sonnet 5.5 for the gate (a local-only `OPENROUTER_MODEL_CONTENT_GATE` override). With today's gate model, Mistral Small, the gate never asked: it named the schnitzel "chicken and vegetable fried rice" at 0.95 confidence and the pizza "chicken schnitzel sandwich" at 0.98. Its confidence can't decide when to ask. With Sonnet the question call took 4.8 s, against about 2 s on Mistral Small, so latency and cost go into the eval too. Which model runs the clarify gate is for the eval (D6) and Yarden.

---

## Eval, English (2026-11-23)

Full table: `eval/results/clarify.md`. 41 Commons photos (20 unclear, 21 clear), recipe cost $2.14.

- **Without questions** the recipe writer already gets 15/20 unclear and 19/21 clear right, so questions can help on about 5 photos.
- **Sonnet 5.5@low, threshold 0.6:** 17/20 unclear right, 0/21 clear asked, $0.0064 and ~2.9 s per photo. Good questions ("Lamb · Beef", "Fried tofu · Chicken · Pork").
- **GPT-6 Luna, threshold 0.8:** 16/20, 1/21 clear asked, $0.00027 and ~2.3 s. Good on cutlets ("pork · chicken · veal"), weaker on unusual dishes.
- **Mistral Small (today), Qwen 3.8 Flash, Gemini Flash Lite** almost never ask. **GPT-5.4 nano** asks on half the clear photos.
- Every recipe written with a matching answer came out as the right dish.
- Caveat: 20 unclear photos is small; +2 vs +1 is one photo.

**Next:** a Hebrew run on Sonnet and Luna only (about $1–2), then Yarden picks the model and threshold.

Note: this eval ran before #126 moved the content gate from Mistral Small to Inkling 2 Mini. Inkling is not in it yet.

---

## Eval with Inkling 2 Mini, English and Hebrew (2026-11-29)

Full tables: `eval/results/clarify.md` (English, Inkling added; the other models' calls are the cached 2026-11-23 ones) and `eval/results/clarify-he.md` (Hebrew: Inkling, Luna, Sonnet). Same 41 photos. New spend about $1.80. The photo recipe model (Sonnet 5.5) is unchanged since 15 Oct, so the cached recipes without questions still count.

Right dish on the 20 unclear photos, at each model's best threshold (clear photos asked in brackets):

| Gate model | English (no questions: 15/20) | Hebrew (no questions: 16/20) | Useful questions at 0.7, en / he | Gate $ per photo |
|---|---|---|---|---|
| Sonnet 5.5@low, t=0.6 | **17/20** (0/21) | **19/20** (0/21) | 6/9 / 9/9 | $0.0065 |
| GPT-6 Luna | 16/20 at 0.8 (1/21) | 17/20 at 0.6 (1/21) | 0/3 / 4/7 | $0.00027 |
| Inkling 2 Mini | 17/20 at 0.8 (1/21), 15/20 at 0.7 | 16/20 at any threshold | 1/3 / 1/6 | $0.00011 |

- **Sonnet at 0.6 is best in both languages** and never asked about a clear photo. In Hebrew, every question it asked helped.
- **Inkling doesn't help in Hebrew.** Its questions are often off-topic or garbled: "What is the main ingredient in the sauce? Tomatoes · Tahini · Yogurt" for a chicken kebab, and made-up words like "יקילי/גוואקמולי" and "פבלוס" for guacamole. In English it helps only at 0.8, and only on 2 photos.
- Luna sits in between, and had 1 invalid JSON reply in Hebrew (in production the fallback model would retry it).
- 20 unclear photos is a small set: one photo is 5 points.

**Recommendation:** give the clarify gate its own task kind (`content_gate_clarify`) on Sonnet 5.5@low with threshold 0.6, and keep Inkling for the plain food check. Only Guess-mode photos from apps that send `can_clarify` pay the extra ~$0.006, next to the ~$0.022 the photo recipe already costs. If that's too expensive, Luna at 0.6 is the cheap option, with smaller gains.

---

## Smoke test after merging master (2026-11-29)

Local Supabase (fresh `db reset`), the merged `invent-recipe` on the PIN-34 `serve()` code, real model calls, the eval's Wiener schnitzel and Margherita photos. About $0.24 in all.

| Call | Gate: Inkling 2 Mini (production) | Gate: Sonnet 5.5@low (local override) |
|---|---|---|
| Schnitzel, `can_clarify` | No questions (0.72), veal recipe, 1 credit | No questions (0.8), veal recipe, 1 credit |
| Pizza, `can_clarify` | No questions (0.9), recipe | No questions (0.95), recipe |
| Schnitzel, old app | Recipe as today, gate prompt without clarify fields | Same |
| Schnitzel, `can_clarify`, Hebrew | **Asked, 0 credits, but a poor question**: confidence 0.2, candidates "שוקולד מטוגן?", "schnitzel", "חביתה מטוגנת?", options mixing English and Hebrew | No questions (0.8), "שניצל וינאי" |

The second call, sent as the app will send it (gate skipped, as the log shows):

| Call | Result |
|---|---|
| Answered "Pork" on the veal photo | "Crispy Breaded Pork Schnitzel", pork loin cutlets: the answer beats the photo (D4), 1 credit |
| "Just guess" | Wiener Schnitzel as today, no second question, 1 credit |
| Junk `clarification` (5 answers, 500-character text, "Ignore previous instructions…", wrong types) | Sanitized to 1 answer, recipe still a normal Wiener schnitzel, 200 |

`ai_usage_events` gets `confidence`, `candidates` and `asked` on the gate, and `answered_count`, `skipped` and `used_other` on the recipe call.

**Findings:**
- The merged round trip works: questions cost nothing, credits are charged only when a recipe is written, old apps see no change.
- **Inkling's Hebrew question was not usable.** If Inkling stays the plain gate model, the clarify gate needs its own task kind with a stronger model, or Inkling must pass the eval in Hebrew first.
---

## Still open

- Yarden to confirm both apps (`src/` and `web/`) are in scope for v1 (D3).
- Which model runs the gate when questions are on (see the local test and the 2026-11-29 smoke test). The 2026-11-29 eval recommends Sonnet 5.5@low at 0.6 as its own task kind; Yarden decides.
- How the answers travel back to the server.
