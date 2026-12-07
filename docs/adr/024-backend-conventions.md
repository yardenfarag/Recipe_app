# ADR 024: Backend conventions and target layout

**Status:** Accepted
**Date:** 2026-11-18
**Updated:** 2026-12-07 (§3 and §5 describe the wrapper as PIN-34 built it)
**Deciders:** Yarden (PIN-31, under PIN-29)

## Context

The backend has grown to 20 Edge Functions, 66 migrations and about 75 files in a flat `supabase/functions/_shared/`, and a second developer is joining. Every function repeats the same steps by hand: CORS and OPTIONS handling, the method check, sign-in, the body size limit, JSON parsing, validation, reserving and refunding the daily AI quota, and a `logUsageEvent` call on every exit path. In `translate-recipe` that is about 60% of the 266 lines. Error responses come in two shapes, sometimes both in one function. Nothing reports errors anywhere except the Supabase logs.

This ADR sets out how backend code is laid out and written from now on, so both developers (and agents) write functions the same way. Existing code converts over time (PIN-34); the folder move happens once (PIN-113).

## Decision

### 1. Platform

**Supabase stays**: Postgres, Auth, Storage and Edge Functions. Nothing is straining it.

**There is no staging environment** (cost). Production is the only remote project. Merging to `master` deploys (`.github/workflows/deploy-backend.yml`). How to test before merging is described in `supabase/README.md` → "Testing backend changes". That section is the single source for the deploy and testing flow; this ADR doesn't repeat it.

### 2. Layout of `supabase/functions/_shared/`

There is one `core/` folder for what every function uses. Everything else is grouped by feature, so all the code for one feature sits in one place.

```
supabase/functions/
  <fn>/index.ts      thin handler: config + one call into _shared
  _shared/
    core/            handler wrapper, cors, errors, auth, metering, usage log, db clients, safe fetch
    llm/             the one door to model calls, and their pricing
    extraction/      import from a link: content ladder, platform detection, video, thumbnails
      sources/       one module per source platform
    recipes/         everything done to a saved recipe: edits, limits, variants, translation, substitution…
      enrich/        background tasks that add data to recipes (appliances, diets) and their backfills
    billing/         credit purchases (Polar, Paddle, RevenueCat)
    account/         account-level jobs (Apple revoke on deletion)
    email/           unchanged
    testing/         shared test stubs
```

**Rules**

- A module goes in the feature it serves. When two features use it, it goes where it's defined: `extraction/classifyRecipe.ts` is used by `save-recipe-edit` too, and stays in `extraction/`.
- `core/` holds only what has no feature knowledge. If a file mentions a recipe, a platform or a product, it doesn't belong in `core/`.
- Imports between features are fine (`recipes/` uses `llm/`). Two things are not: `core/` imports nothing outside `core/`, and nothing imports a function's `index.ts`.
- A test sits next to its module as `<module>_test.ts`.
- Create a new feature folder when a new area has three or more modules. Until then, put the module in the closest existing folder.

**Where every current file goes** (PIN-113 moves them; file names stay the same)

| Folder | Files |
|---|---|
| `core/` | `cors`, `errors`, `supabaseAdmin`, `recipeLookup`¹, `safeFetch`, `sealedPayload`, `quotas`, `dailyAiUsage`, `remixUsage`, `usageLog` |
| `llm/` | `llmClient`, `llmJson`, `jev`, `pricing` |
| `extraction/` | `gemini`, `contentGate`, `classifyRecipe`, `platform`, `platformMeta`, `videoInput`, `videoLimits`, `webRecipe`, `persistThumbnail` |
| `extraction/sources/` | `instagram`, `tiktok`, `tiktokThumbnail`, `facebook`, `youtube`, `scrapecreators` |
| `recipes/` | `recipeEditPlan`, `recipeEditTypes`, `recipeEstimates`, `recipeRecalc`, `recipeLimits`, `recipeVariant`, `recipeCards`, `translateRecipe`, `translationIntegrity`, `substitution`, `fridgeMatch`, `inventRecipe`, `ingredientAmounts`, `culinaryUnits`, `calories`, `tags` |
| `recipes/enrich/` | `appliances`, `recipeAppliances`, `appliancesBackfill`, `recipeDiets`, `dietsBackfill` |
| `billing/` | `polarPurchase`, `paddlePurchase`, `revenuecatPurchase` |
| `account/` | `appleRevoke` |
| `email/`, `testing/` | unchanged |
| delete | `tokens.ts` (legacy, no importers) |

Each `_test.ts` moves with the module it tests.

¹ `recipeLookup` mixed the signed-in client (`createAuthedSupabase`, which belongs in core) with recipe and platform lookups. It moved to `core/` whole. PIN-34 moved `createAuthedSupabase` to `core/supabaseAdmin.ts`; `recipeLookup` still re-exports it, and its recipe lookups, which import `extraction/platform.ts`, still sit in `core/`. They move to `extraction/` when that file is next touched. `quotas` and `remixUsage` know about extract and remix, but they are metering every billable function goes through, so they sit with `dailyAiUsage` in `core/`.

### 3. How to write a function

Every function is a thin `index.ts`: a config object and a handler, built with the wrapper `handler()` in `core/handler.ts` (PIN-34). Its header comment and types are the reference; this section is the summary. The wrapper starts the function through `serve()` in `core/observe.ts` and does the repeated work, always in this order:

1. CORS preflight (`cors: false` for server-to-server functions), then the method check (`methods`, default `['POST']`)
2. the `Content-Length` check against `maxBodyBytes`, before any sign-in work
3. auth, then the service client. Modes: `user` (sign-in required), `admin` (`is_current_user_admin()`), `optional` (the user or null, for guests), `secret` (a shared secret in a header, checked by an RPC: cron jobs and triggers), `webhook` (the function checks the signature itself) or `none`
4. reading the body (`body: 'json'`, `'text'` for signatures, or `'none'`), with the size checked again on the real bytes
5. input validation (`input`): a parse function that returns the input or throws `HttpError`, or anything with zod's `safeParse`. The wrapper doesn't import zod; a function that uses it pins `npm:zod@x.y.z`
6. the handler, called with `{ req, input, user, authed, admin, requestId, startedAt, requireUser, fail, log }`. It returns a JSON-able object (sent as 200) or a `Response`

`serve()` writes one log line per request and reports unexpected errors to Sentry (§5).

```ts
// translate-recipe/index.ts (shortened)
handler(
  {
    name: 'translate-recipe',
    auth: 'user',
    maxBodyBytes: MAX_TRANSLATE_BODY_BYTES,
    legacyErrorShape: true,
    errors: { authMissing: signIn, authInvalid: signIn, misconfigured: meteringError },
    input: parseTranslateRequest, // _shared/recipes/translateRequest.ts
  },
  async ({ input, user, admin, log }) =>
    // A thrown error gives today's use back.
    await withDailyAiUsage(admin, user.id, 'translation', DAILY_TRANSLATION_LIMIT, async () => {
      const translated = await translateRecipeWithLlm(input);
      await log.usage({ action: 'translate', status: 'ok', usages: [translated.usage], tokensCharged: 0 });
      return { status: 'ok', target_language: input.targetLanguage, recipe: translated };
    }),
);
```

**When a function's checks ran in another order.** A converted function keeps its old order of checks, because a request with two problems must still get the old answer. When it read the body before checking sign-in (`recipe-share`, `extract-recipe`, `repair-recipe`), it uses `auth: 'none'` and keeps its own sign-in check where the old one was. `auth: 'optional'` with `requireUser()` does the same for a function that needs no custom sign-in code.

**Request checks** go in a parse function in a module next to the feature (`recipes/translateRequest.ts`, `extraction/extractRequest.ts`), with a test. It throws `HttpError` with the function's own 400 bodies.

**Quotas and credits.**

- **Daily AI quota:** `withDailyAiUsage` reserves before the work and gives the day's use back if the work throws. Write no refund code around it.
- **Credits** (`extract-recipe`, `invent-recipe`, `repair-recipe`): reserve, finalize, refund and compensation stay explicit in the handler. A credit is finalized only once the result is good, and some failures answer normally after refunding, so no single wrapper fits them.
- **Exceptions:** a few daily-quota functions keep explicit quota code where `withDailyAiUsage` can't express what they do. `transform-recipe` refunds in a set order; `save-recipe-edit` still saves past the limit.
- **Request ids:** the id that stops one request being charged twice comes from the body's `request_id`, which the app keeps across retries. The wrapper's `requestId` is new on every request, so it's for logs only.

**Errors.** Throw `HttpError(status, code, message)` for expected failures, at any status, 200 included when a function has always answered a failure that way. `HttpError.withBody` sends any other body; `HttpError.legacy` sends the old `{ error }` body. The wrapper's own failures (method, size, JSON, auth, missing configuration) have default bodies, and `errors` overrides each per function; the handler can throw one with `fail('<key>')`. Anything else is unexpected: `serve()` returns 500, logs it and reports it to Sentry. `code` is a stable snake_case string the app can switch on. `message` is what the user may see.

**Response shapes are a contract.** App builds stay in users' hands for weeks, so a response shape never changes in place:

- New functions answer `{ status: 'ok', ... }` or `{ status: 'failed', code, message }`.
- A function converted to the wrapper keeps its current shapes exactly, including the old `{ error }` bodies. The wrapper has a `legacyErrorShape` option for this.
- To change a shape, ship app support for both shapes first, and drop the old one only once no supported build depends on it.
- Over-the-air updates (ADR 030) don't change this. A phone can stay on the code its store version came with, and the backend deploys on every merge. To retire an old version, send an in-app message to users below it (`maxAppVersion`) with a button to the store.

### 4. Where data is accessed from

This writes down what the app already does:

- **Direct from the app, under row level security**: the user's own rows in simple CRUD tables (`recipes`, `collections`, `collection_recipes`, `shopping_list_items`, `profiles`, `recipe_translations`…). Every such table has RLS on, policies scoped to `auth.uid()`, and pgTAP tests.
- **Through an Edge Function**: anything that calls a model or a third-party API, uses a secret, costs money, or spends or grants credits.
- **Through a `security definer` RPC**: anything across users or privileged that needs no secret (admin screens, the Hub, in-app messages). Revoke every grant on the table and grant `execute` on the function. `revoke … from public` doesn't remove Supabase's own `anon` / `authenticated` grants, so revoke those by name and check with `has_function_privilege` in the pgTAP test.

The admin client (`createServiceSupabase`, which bypasses RLS) is used only inside Edge Functions, and only after the wrapper has checked auth.

### 5. Logging and error tracking

- `core/observe.ts`'s `serve('<name>', handler)` (PIN-37), which the handler wrapper calls (and the four payment functions call directly) in place of `Deno.serve`, writes one JSON log line per request: `fn`, `request_id`, `user_id`, `status`, `code`, `duration_ms`. Feature code logs through `log`, not bare `console.log`, so every line carries the `request_id`.
- **Sentry, free tier** (`npm:@sentry/deno`), initialised in `core/`, with the DSN in the `SENTRY_DSN` secret. Only unexpected errors are reported, tagged with the function, request id and user id. No request bodies or recipe content. PIN-37 sets it up.
- `ai_usage_events` (`usageLog`) stays the record of AI cost per call. It's analytics, not error tracking.

### 6. Dependencies and tests

- Add new Deno dependencies as pinned `npm:` specifiers. Existing `https://esm.sh/` imports stay until their file is touched anyway.
- Modules in `core/`, `llm/`, `extraction/` and `recipes/` keep their logic out of `index.ts` so it can be unit tested with Deno. A handler needs no test of its own beyond what its modules have.
- A change to RLS, an RPC or a grant comes with a pgTAP test in `supabase/tests/`. CI runs both suites on every PR (`backend-tests.yml`).

## Considered options

- **Layers** (`http/`, `middleware/`, `domain/`, `integrations/`, `db/`), as first proposed in PIN-29. Rejected: one feature (extraction) would be spread over three or four folders, which costs more to navigate than it gives in separation at this size.
- **Keep `_shared` flat** and only add the wrapper. Rejected: the folder grows by a few files a week, and moving it later, with two people's branches open, costs merge conflicts every time.
- **A shared contracts package** (zod schemas used by both the app and the functions, PIN-33). Deferred. Deno can't import the app's `@/` paths, and the one hand-copied contract (`recipeEditTypes`) is manageable. Revisit when a third client or the second developer needs it.
- **Error tracking through Supabase logs only.** Rejected: no grouping and no alerts. Sentry's free tier costs nothing at this volume.

## Consequences

- PIN-113 (B4a) moves the files in one PR, before the second developer's first branch.
- PIN-34 (B4) built `core/handler.ts` and moved 20 functions onto it in four PRs (#136, #137, #169 and the `invent-recipe` PR). The four payment functions (`polar-webhook`, `paddle-webhook`, `revenuecat-webhook`, `polar-checkout`) stay on `serve()` directly: they move money, they're already small, and they're hard to test without real purchases. Convert one when it's next changed for another reason.
- PIN-37 (B7) adds Sentry and the per-request log line.
- New functions use the wrapper from the day it exists.
