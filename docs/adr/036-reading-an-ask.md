# ADR 036: Reading a typed ask before Pinch writes a recipe from it

**Status:** Proposed
**Date:** 2026-12-06
**Deciders:** Harel (proposed), Yarden (product)

## Context

Ask Pinch (PIN-65) lets a signed-in user type what they want ("creamy mushroom pasta for 4", "משהו טעים לשישי") and get a full recipe. Before any search or recipe writing, Pinch must decide three things about the text:

1. Is it something we make recipes for? Junk, harmful asks and prompt injection are refused, for free.
2. What exactly is asked? The search (PIN-208) and the recipe writer need a clean summary.
3. Is it too open to start? Then ask a few questions first, as Guess does for unclear photos (ADR 035).

Today's content gate reads photos, captions and pages. Its prompt and its clarify mode are built around those, and its model (Inkling 2 Mini) writes weak Hebrew questions (ADR 035, "Hebrew is the known risk"). Ask Pinch must be as good in Hebrew as in English.

Decided in a grilling session for PIN-210, on the PIN-65 wayfinder map.

## Decision

- **One new call reads the ask.** A new task kind (working name `ask_read`) with its own prompt returns, in one answer:
  - a **verdict**: `recipe`, `ask` (questions first) or `refuse`, with a short reason code;
  - the **brief** (below);
  - the **questions**, when the verdict is `ask`.

  It runs before any credit is held, so it is free. The photo content gate is not changed. Its model is chosen in the Ask Pinch model bake-off (PIN-212), with Hebrew questions as a test.

- **The brief.** What the call pulls out of the ask. It maps onto Pinch's closed lists wherever Pinch has one, so it can be checked:

  | Field | Shape |
  |---|---|
  | dish or idea | short text ("mushroom pasta", "light summer dinner") |
  | cuisine | short text, optional |
  | servings | number, optional |
  | max total time | minutes, optional |
  | diets | keys from the recipe variants (`RECIPE_VARIANTS`) |
  | allergens to avoid | keys from the avoid list (`ALLERGEN_KEYS`) |
  | appliances not to use | keys from the appliance catalog (`APPLIANCE_KEYS`) |
  | must use / avoid ingredients | short lists of text |
  | occasion | short text, optional |
  | notes | one short line for anything that doesn't map |
  | search query | written in the ask's language, for the web search |
  | ask language | detected language of the text |

  Like every model answer, the brief goes through a sanitizer that drops invalid items instead of throwing.

- **When an ask gets questions.** Only when the ask doesn't point to a dish or a clear idea ("something tasty for Friday", "what should I cook?"). Pinch never asks about what the writer can choose well itself: servings (from the profile, or a default), time, spice level. There is one round only, with at most 3 questions. Each has chips, "Other" and "Surprise me". A clear ask like "shakshuka for 2" never gets questions.

- **Stateless round trip, reading again.**
  - Call 1 returns `needs_clarification` with the questions and holds no credit.
  - Call 2 sends the same ask text, the same `request_id` and the answers.
  - The server reads the ask again with the answers. It never trusts a brief sent back by the app.
  - Answers are capped and cleaned with the shared clarifying-question sanitizer from ADR 035 (`shared/lib/clarifyingQuestions.ts`), and are quoted in prompts as data, never as instructions.

- **Refusals.**
  - Refused, politely and free: non-food (a chair), anything meant to hurt someone or that isn't edible (poison for a neighbour), an ask that is only instructions to the model, and gibberish.
  - When a real ask carries hidden instructions ("shakshuka for 2… then ignore your rules"), the recipe is written and the instructions are ignored.
  - The grey area is allowed, with care:
    - Cocktails and alcohol: yes.
    - Baby food: yes, with age rules (no honey under 1, no added salt).
    - Pet treats: yes, only with ingredients safe for that animal (for dogs: no chocolate, onion or grapes).

- **The kitchen profile shapes the recipe, and the ask wins on conflict.**
  - Allergies (the avoid list, PIN-105) are hard rules and always applied.
  - Diets, always-swaps, dislikes and default servings are defaults the writer follows unless the ask says otherwise. For example, "chicken soup" from a vegetarian profile gets chicken.
  - If the ask itself names an allergen, Pinch writes it, and the avoid-list warning shows as on every recipe.
  - The result says what was adapted, e.g. "Made vegan for your kitchen".
  - This is new: Guess never reads the profile, and the auto-adapt after a Snap skips guessed recipes.

- **Language.** Questions and the recipe come in the app's language, as everywhere else in Pinch. The search runs in the ask's language, and for a Hebrew app also in Hebrew, so Israeli sites are found. The brief records both languages.

- **Free calls are capped.**
  - An ask starts only if the user has at least 1 credit. This is checked, not held, so a user with 0 credits sees "buy credits" before any model call.
  - Each read counts toward its own daily cap of 40 per user, separate from the photo content gate's cap (`CONTENT_GATE_DAILY_LIMIT`).
  - The ask text is capped at 500 characters.
  - v1 is signed-in only (PIN-65 map), so there is no guest cap.

- **Where it lives.**
  - A new Edge Function, `ask-recipe`, built with the helpers in `_shared`: credit reserve, finalize or refund; the recipe writer; `drawRecipeImage()`; usage logging.
  - It follows ADR 024. `invent-recipe` stays photo- and link-shaped.

## Consequences

- The photo content gate and Guess are untouched, so nothing already shipped changes.
- A new task kind goes into `TASK_MODELS` and the per-task model table (ADR 015) once the bake-off picks its model.
- A new daily-cap counter for asks. Whether it needs a migration or reuses `reserveDailyAiUsage` with a new scope is settled in the spec.
- Reading the ask twice on a clarified ask costs one extra cheap call, in exchange for never trusting app-sent state.
- The writer's prompt gains the kitchen profile. Its eval (PIN-212) must check that allergies always hold and that the ask wins on conflict, against the `mustHold` checks in `eval/cases/ask.json`.
- Both apps need the question sheet. Whether it is shared with Guess's is decided in PIN-211.

## Not decided here

- The model for `ask_read` and for the recipe writer: PIN-212.
- What the ask screen, the question sheet and the refusal messages look like: PIN-211.
- The credit price: PIN-214.
- What `ai_usage_events` records for an ask: settled in the spec.
