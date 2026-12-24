# Pinch — Workflows & Product Guide

**Last updated:** 2026-10-15  
**Audience:** Anyone joining the project, or revisiting after time away.

This document explains **every major workflow** in Pinch: what happens, which pieces of code own it, and **why it exists**. For product vocabulary, see [`GLOSSARY.md`](./GLOSSARY.md). For decision history, see [`adr/`](./adr/).

---

## 1. What Pinch is

Pinch turns a social cooking video into a clean, usable recipe.

1. User pastes (or shares) a YouTube / Instagram / TikTok link  
2. A Supabase Edge Function fetches platform content and asks an AI model (through OpenRouter, ADR 015) to extract a structured recipe  
3. User previews, optionally remixes (scale servings, swap ingredients, dietary variants), then saves  
4. Saved recipes live in a personal library — locally for guests, in Supabase when signed in  

**Vision (one line):** Snap a recipe from social media → get a clean, structured, scalable recipe with smart substitutions.

---

## 2. Tech stack (why these tools)

| Layer | Tool | Why |
|-------|------|-----|
| Mobile app | **Expo SDK 54** + Expo Router | Cross-platform iOS/Android; file-based screens; Expo Go for fast iteration |
| UI | **React Native** + **NativeWind v4** | Familiar React patterns; Tailwind-style styling |
| Backend / DB | **Supabase** (Postgres + Auth + Storage + Edge Functions) | Auth, RLS-protected recipes, serverless AI pipeline without a custom server |
| AI | **OpenRouter**, one model per task (ADR 015) | GPT-6 Luna for text, Claude Sonnet 5.5 for photos, GPT-6.1 Sol for translate, Gemini 3.5 Flash for video, Jev for gates |
| Platform metadata | **YouTube Data API** (optional) + **ScrapeCreators** (IG/TikTok) | Models cannot reliably fetch social URLs alone; keys must stay server-side |
| Local guest data | **AsyncStorage** | Try the product before signing up (ADR 002) |
| Share-into-app | **expo-share-intent** (dev build) | “Share → Pinch” from other apps (ADR 010); disabled in Expo Go |

```
┌──────────────────────────┐     URL / share      ┌─────────────────────────────┐
│  Pinch (Expo)            │ ──────────────────►  │  Supabase Edge Functions    │
│  Library · Snap · Favs   │                      │  extract-recipe             │
│  Settings · Recipe views │ ◄──────────────────  │  suggest-substitution       │
│                          │   recipe JSON        │  transform-recipe           │
│                          │                      │  backfill-thumbnails        │
│                          │     CRUD / auth      ├─────────────────────────────┤
│                          │ ◄──────────────────► │  Postgres + Auth + Storage  │
└──────────────────────────┘                      └─────────────────────────────┘
```

**Why extraction is server-side (ADR 001):**

1. Social platforms need dedicated fetchers — a model's own URL fetching is not enough  
2. API keys (OpenRouter, YouTube, ScrapeCreators) must never ship in the app  
3. Client-side scraping hits CORS / ToS walls  

---

## 3. App map (screens & routes)

| Route | Screen | Job |
|-------|--------|-----|
| `/(tabs)/` (`index`) | **Library** | Personal recipe list: search, sort, favorite, delete |
| `/(tabs)/favorites` | **Favorites** | Hearted recipes only |
| `/(tabs)/add` | **Snap** | Paste URL → “Fork it!” → extraction |
| `/(tabs)/settings` | **Settings** | Account, avatar, theme, migration retry |
| `/settings/recipe` | Recipe prefs | Measurements + kitchen profile (diets, swaps, auto-apply) |
| `/recipe/preview` | **Preview** | Unsaved extraction result + Save |
| `/recipe/[id]` | **Recipe detail** | Saved recipe (guest id `guest-…` or Supabase uuid) |
| `/events`, `/events/new` | **Cooking for guests** | Events coming up and past ones; the form for a new one (PIN-223) |
| `/events/[id]` | **Event menu** | Dishes by course, swap, add your own; `/edit`, `/list`, `/share` under it |
| `/m/[token]` | **Menu for guests** | The menu behind a link, signed in or not |
| `/auth` | **Welcome** (modal) | Email / Apple / Google sign-in & sign-up |

Root wiring (`src/app/_layout.tsx`): theme → error boundary → auth → share-intent router → stack navigator.

Tabs: `src/components/app-tabs.tsx` (Library, Favorites, Snap, Settings).

---

## 4. Core workflows

### 4.1 Snap a recipe (paste URL)

**User story:** “I saw a cooking video. I want the ingredients and steps without scrubbing the video.”

**Flow:**

1. Open **Snap** (`src/app/(tabs)/add.tsx`)  
2. Paste a YouTube, Instagram, or TikTok URL  
3. Tap **Fork it!**  
4. App calls `extractRecipe()` → Edge Function `extract-recipe`  
5. Outcomes:
   - **Cached hit** (signed-in, same URL already saved) → open existing recipe  
   - **Guest duplicate** (local match) → open existing guest recipe  
   - **`coming_soon` / `failed`** → banner message, no save  
   - **`full` / `partial`** → stash draft (`recipeDraft`) → navigate to **Preview**  

**Why:** This is the product’s primary loop. Paste-URL works in Expo Go; Share Sheet is additive (below).

**Key files:** `add.tsx`, `src/lib/supabase/extractRecipe.ts`, `supabase/functions/extract-recipe/`

### 4.1b Guess the recipe (invent)

**User story:** “I have a photo of a cake / a food TikTok with no recipe. Guess how I’d cook it at home.”

**Flow:**

1. Snap tab → **Guess the recipe** (or Snap a plated dish and confirm the handoff)  
2. Cheap food gate rejects non-food (`not_food`, no credit)  
3. `invent-recipe` writes a full home-cook recipe (`extraction_source: invented`)  
4. Preview shows a persistent “Guessed” banner; save as usual (1 extract credit)

**Why:** Snap must stay faithful extraction. Invent is a separate, labeled guess. See [ADR 014](./adr/014-how-to-cook-this.md).

**Key files:** `add.tsx`, `src/lib/supabase/inventRecipe.ts`, `shared/lib/contentGate.ts`, `supabase/functions/invent-recipe/`, `supabase/functions/_shared/extraction/contentGate.ts`

---

### 4.2 Share Sheet → Snap (dev build)

**User story:** “I’m in TikTok/YouTube — Share → Pinch — done.”

**Flow:**

1. OS share targets Pinch (`expo-share-intent`)  
2. `ShareIntentRouter` sends the user to `/add` if they aren’t already there  
3. Snap screen reads the shared URL and auto-runs **Fork it!**  

**Why:** Removes copy-paste friction. Native share requires a **development/production build**, not Expo Go (ADR 009 / 010). Provider is disabled in Expo Go to avoid noise.

**Key files:** `_layout.tsx`, `useShareIntentRouter.tsx`, `add.tsx`

---

### 4.3 Extraction pipeline (Edge Function)

**User story:** “Turn messy social content into a real recipe.”

**Flow (`extract-recipe`):**

1. Parse `{ url }`  
2. **Detect platform** (`youtube` | `instagram` | `tiktok` | `unknown`)  
3. If platform not in `LIVE_PLATFORMS` → `coming_soon` (ADR 003)  
4. If signed in → **dedupe** against user’s library (canonical URL / video id) → return `cached: true`  
5. **Fetch platform meta:**
   - YouTube: Data API (description, comments) + thumbnail helpers  
   - Instagram / TikTok: ScrapeCreators  
6. Run the **content ladder** (ADR 004, ADR 015): one text call with description, comments and captions; then a video call only if the text was partial and the clip is under 3 minutes  
7. **Classify:** `full` | `partial` | `failed`  
8. Return structured recipe JSON (**does not save** — client owns persistence)

**Why:** Recipes on social live in captions, comments (“recipe?”), and spoken audio. A single source misses most of them. Partial results still give value (e.g. ingredients without perfect steps). Saving stays on the client so guests can use AsyncStorage and signed-in users can preview before commit.

**Key files:** `supabase/functions/extract-recipe/index.ts`, `_shared/extraction/recipeExtraction.ts`, `_shared/extraction/platform.ts`, `_shared/extraction/sources/youtube.ts`, `_shared/extraction/sources/instagram.ts`, `_shared/extraction/sources/tiktok.ts`, `_shared/extraction/sources/scrapecreators.ts`, `_shared/core/recipeLookup.ts`

---

### 4.4 Preview → Save

**User story:** “Show me what you found before I keep it.”

**Flow:**

1. Preview reads in-memory draft (`src/lib/recipeDraft.ts`)  
2. `RecipeView` lets the user scale servings, swap ingredients, or apply dietary variants **before** save  
3. **Save recipe:**
   - **Guest:** `saveGuestRecipe` (max 3 — ADR 002); quota exceeded → sign-up prompt  
   - **Signed in:** `saveRecipe` → Supabase `recipes` table  

**Why:** Extraction is imperfect; preview builds trust. Guest quota proves value before auth friction. Remix-before-save means the saved copy matches what they want to cook.

**Key files:** `recipe/preview.tsx`, `guestRecipes.ts`, `supabase/recipes.ts`, `RecipeView.tsx`

---

### 4.5 Guest mode & migration

**User story:** “Let me try Pinch without an account — then keep my recipes when I sign up.”

**Flow:**

| Step | Behavior |
|------|----------|
| Browse / Snap | Works without auth |
| Save | Up to **3** recipes in AsyncStorage (`pinch:guest-recipes`) |
| 4th save | Alert → Sign up |
| Sign in / Sign up | `AuthProvider` runs `migrateGuestRecipesToSupabase` |
| Success | Rows inserted with `migrated_from_guest: true`; local store cleared |
| Failure | Local recipes kept; Settings shows retry |

**Why:** Low-friction onboarding + a natural conversion moment. Cloud recipes always have `user_id`, so RLS stays simple (ADR 002).

**Key files:** `guestRecipes.ts`, `migrateGuestRecipes.ts`, `useAuth.tsx`, Settings migration banner

---

### 4.6 Auth

**User story:** “Sync my library across devices / unlock unlimited saves.”

**Providers (ADR 007):**

- Email + password  
- Apple Sign In (when available)  
- Google OAuth  

Session lives in AsyncStorage via the Supabase client. Profile row is created by a DB trigger on signup (`0001_init.sql`).

**Why:** Email is enough for Expo Go testing; Apple/Google match mobile expectations. Auth gates cloud sync and unlimited saves — not the first Snap.

**Key files:** `auth.tsx`, `lib/supabase/auth.ts`, `useAuth.tsx`

---

### 4.7 Recipe Library

**User story:** “Show me everything I’ve snapped, find one fast, remove junk.”

**Flow:**

1. `useRecipes` loads guest list **or** Supabase list based on auth  
2. Optional **thumbnail backfill** for older YouTube `hqdefault`/`sddefault` images  
3. Top of the page (PIN-226): the My Library / Hub switch, search (a pasted link starts a Snap) with Filter, then one row of chips: All, Favorites, collections  
4. Filter holds the rest: ready in 30 minutes, vegetarian, not cooked yet, mostly at home, sort, photos or rows, tags (`recipeListQuery`)  
5. Tap a card → detail; ♥ → favorite; “…” or long-press → menu  

**Why:** People come here to pick a recipe, so the photos are the page and everything else is one tap away (PIN-226). Rows are still there under Filter → Show as. Focus-refresh keeps the list current after save/sign-in.

**Key files:** `(tabs)/index.tsx`, `useRecipes.ts`, `LibraryTabs.tsx`, `HomeToolbar.tsx`, `FilterSheet.tsx`, `RecipeCard.tsx`, `recipeListQuery.ts`

---

### 4.7b Cooking for guests

**User story:** "Eight people on Friday, one can't have nuts and one is vegan. What do I cook, and what do I buy?"

**Flow:**

1. Open it from the card in the Library or from Settings. The form starts with the host's own allergies, diets and kitchen
2. **Suggest a menu** picks dishes by course from the Library and the Hub. It never loosens an allergy or diet: a course stays short instead
3. Swap any dish, take one out, or add your own recipe. The page says how much of each to make and what to check
4. **See the shopping list** joins all dishes by aisle, with what is at home set apart. Sent dishes are not offered again
5. **Share the menu** as a picture or a link (`pinch-app.io/m/<token>`). Neither shows who the guests are or what they can't eat

**Why it's built this way:** [ADR 038](./adr/038-cooking-for-guests.md)

**Key files:** `shared/lib/events/`, `shared/lib/picture/`, `shared/lib/supabase/events.ts`, `src/app/events/`, `web/components/events/`, `supabase/functions/event-share/`, `workers/share-page/src/menu.ts`

### 4.7c Share a collection

1. In the Library, the cook opens a collection's menu and taps **Share collection**. `collection-share` stores a copy of its 50 newest recipes and answers with the link `https://pinch-app.io/c/<token>`. Sharing again updates the copy behind the same link.
2. Anyone with the link sees the recipes, without an account. Notes, cooked photos and the owner's name are not in it.
3. **Save all** (after signing in) puts the recipes in the Library, in a collection of the same name. One recipe can be saved on its own. A recipe the person already has is not saved twice.
4. Deleting the collection turns the link off. Decisions: ADR 048.

**Key files:** `supabase/functions/collection-share/`, `shared/lib/supabase/collectionShare.ts`, `src/app/c/`, `web/app/(open)/c/`, `workers/share-page/src/sharedCollection.ts`

---

### 4.7c Cooking around a dog or a cat

**User story:** "The dog always gets the last bite. Is there anything in this that is bad for her?"

**Flow:**

1. Say which pets you have, in onboarding or in Settings → Recipe. Without it, nothing below shows a warning
2. A recipe with a food that is bad for them says so: "Not for dogs: onion, garlic". With nothing found it says "Nothing from our 'bad for dogs' list found", never "safe"
3. **Dog-friendly** and **Cat-friendly** are in the remix list. Each is a small treat, not a meal
4. **Treats for dogs and cats** in the Hub has the homemade treats. They stay out of the meal plan, event menus and the rest of the Hub

**Why it's built this way:** [ADR 044](./adr/044-cooking-around-pets.md). A vet still has to confirm the [food lists](./research/pet-foods-for-a-vet.md)

**Key files:** `shared/lib/petFoods.ts`, `shared/lib/pets.ts`, `shared/lib/petTreats.ts`, `supabase/functions/_shared/recipes/petTreats.ts`, `workers/share-page/src/collections.ts`

---

### 4.8 Favorites

**User story:** “Pin the recipes I actually cook.”

**Flow:** Heart on a row or detail → `toggleRecipeFavorite` (guest: AsyncStorage field; signed-in: DB column from `0004_recipe_favorites.sql`). Favorites tab filters with `getFavoriteRecipes`.

**Why:** Library will fill with experiments; Favorites is the short list for weeknight cooking.

**Key files:** `(tabs)/favorites.tsx`, `recipeFavorites.ts`

---

### 4.9 Recipe detail & cooking helpers

**User story:** “I’m cooking — adjust portions, swap what I don’t have, remix for my diet.”

Shared UI: `RecipeView` (preview + detail).

| Feature | How | Why |
|---------|-----|-----|
| **Serving scale** | Client math on quantities | Instant, free, no AI needed |
| **Calories display** | Scaled with servings (`recipeCalories`) | Honest numbers when portions change |
| **Cost / effort / time** | From extraction; cost symbols localized (ADR 008) | Quick “is this worth it tonight?” signals |
| **Substitution (Swap)** | Modal → `suggest-substitution` Edge Fn → 2–3 alternatives | Missing one ingredient shouldn’t kill the cook (ADR 005) |
| **Dietary variants** | Modal → `transform-recipe` (healthier, vegan, GF, dog-friendly, …) | Whole-recipe remix without re-extracting the video |
| **Favorite** | Detail header heart | Same as library pin |
| **Partial banner** | When `extraction_status === 'partial'` | Honest about incomplete extraction |

**Key files:** `RecipeView.tsx`, `SubstitutionModal.tsx`, `RecipeVariantModal.tsx`, `suggestSubstitution.ts`, `transformRecipe.ts`, edge functions under `supabase/functions/`

---

### 4.10 Duplicate / “already saved” detection

**User story:** “Don’t make me extract the same video twice.”

- **Signed in:** Edge Function looks up by canonical URL / platform id (`recipeLookup`, unique URL migration `0005`)  
- **Guest:** `findExistingGuestRecipe` before calling extract  

**Why:** Saves money (model and scraping calls), time, and library clutter.

---

### 4.11 Thumbnail backfill

**User story:** “My old YouTube recipes look blurry / broken in the list.”

When the library loads, recipes with weak YouTube thumbnails call `backfill-thumbnails`, then persist updated `image_url` (guest or Supabase). Session cache avoids repeat calls.

**Why:** Early extractions used lower-quality defaults; backfill upgrades without re-running full extraction.

**Key files:** `backfillRecipeThumbnails.ts`, `backfill-thumbnails/`, `recipeImageSource.ts`, `RecipeImage.tsx`

---

### 4.12 Settings & profile

**User story:** “Account, looks, and fixing a failed sync.”

- Sign in / Sign out  
- Avatar upload (camera or library → Supabase Storage)  
- Light / dark / system theme  
- Retry guest → cloud migration if it failed  

**Why:** Identity + comfort + recovery for the one-time migration path.

**Key files:** `settings.tsx`, `useProfile.ts`, `ThemeToggle`, `uploadAvatar`

---

### 4.13 Error boundary

Root `ErrorBoundary` catches render crashes so one bad recipe screen doesn’t white-screen the whole app.

**Why:** Mobile resilience; clearer recovery than a blank screen.

---

## 5. Data model (mental model)

**Recipe** (`shared/types/recipe.ts`) mirrors the `recipes` table:

- Source: `title`, `original_url`, `platform`, `image_url`  
- Content: `ingredients[]`, `instructions[]`, `servings`  
- Estimates: `calories`, `estimated_time_minutes`, `cost_estimate`, `effort_level`  
- Extraction meta: `extraction_status`, `extraction_source`, `missing_fields`, `calories_reasoning`  
- Product flags: `is_favorite`, `migrated_from_guest`  

**Migrations:**

| File | Adds |
|------|------|
| `0001_init.sql` | profiles, recipes, RLS |
| `0002_profile_avatar.sql` | avatar storage path |
| `0003_extraction_metadata.sql` | extraction source / reasoning fields |
| `0004_recipe_favorites.sql` | `is_favorite` |
| `0005_unique_recipe_url.sql` | per-user unique URL constraint |

Guests use the same shape with ids like `guest-<timestamp>-…` and no `user_id`.

---

## 6. Edge Functions cheat sheet

| Function | Input | Output | Why it exists |
|----------|-------|--------|---------------|
| `extract-recipe` | `{ url }` or `{ image_base64 }` | `{ status, platform, recipe?, message?, cached?, code? }` | Core Snap pipeline; food gate before credit |
| `invent-recipe` | `{ url }` or `{ image_base64 }` | `{ status, platform, recipe?, code? }` | Guess the recipe — invent after food gate |
| `suggest-substitution` | ingredient + recipe context | 2–3 alternatives + rationale | Per-ingredient Swap |
| `transform-recipe` | `{ variant, recipe }` | remixed recipe + summary | Dietary / lifestyle remix |
| `collection-share` | `{ action, collection_id? / token?, recipe_id? }` | the link, the shared collection, a recipe in it, or what was saved | Share a collection with a link and save from it (ADR 048) |
| `event-share` | `{ token }` | `{ status, event }` | The menu behind an event's link, for guests without an account |
| `backfill-thumbnails` | `{ videoIds, recipeIds }` | updated thumbnail URLs | Upgrade legacy YouTube images |

Secrets (server only): `OPENROUTER_API_KEY`, `SCRAPECREATORS_API_KEY`, optional `YOUTUBE_API_KEY`, optional per-task `OPENROUTER_MODEL_<KIND>` overrides (ADR 015). Setup: [`supabase/README.md`](../supabase/README.md).

---

## 7. Client library map

| Module | Role |
|--------|------|
| `guestRecipes.ts` | Local guest CRUD (saves disabled; migrate residual on signup) |
| `migrateGuestRecipes.ts` | Guest → Supabase on sign-in |
| `recipeDraft.ts` | In-memory handoff Snap → Preview |
| `findExistingRecipe.ts` | Guest duplicate check |
| `recipeFavorites.ts` | Normalize + toggle favorite |
| `recipeListQuery.ts` | Search / sort / favorites filter |
| `recipeVariants.ts` | Variant keys & labels for remix UI |
| `recipeCalories.ts` | Display calories for scaled servings |
| `recipeImageSource.ts` | Resolve displayable image URI |
| `platformUrls.ts` / `youtube.ts` | URL / id helpers on the client |
| `formatQuantity.ts` / `formatCostEstimate.ts` | Display formatting |
| `backfillRecipeThumbnails.ts` | Client orchestrator for thumbnail upgrades |
| `supabase/*` | Auth, recipes CRUD, edge-function clients |

---

## 8. End-to-end journeys (happy paths)

### A. First-time guest

Empty Library → Get started → Snap YouTube URL → Fork it! → Preview → Save (1 of 3) → Library shows recipe → cook with scale/swap.

### B. Hit the free limit

Save #4 as guest → “Free limit reached” → Sign up → migration runs → unlimited cloud library.

### C. Signed-in re-snap

Paste a URL already in the library → Edge Function returns `cached` → opens the existing recipe (no model spend).

### D. Share from another app (dev build)

Share link → Pinch → Snap auto-fills and Forks → Preview / cached recipe.

### E. Dietary remix while cooking

Open recipe → Remix → “Vegan” → `transform-recipe` → ingredients & steps update in the session (preview can save the remixed version; detail remix is session-local unless you re-save elsewhere).

---

## 9. What is intentionally out of scope (for now)

These are useful to know so workflows aren’t expected where they don’t exist yet:

- Full recipe editor (manual rewrite of every field)  
- Manual paste-fallback when extraction fails (ADR 004)  
- Multi-user / shared cookbooks  
- Precise grocery pricing (cost is `$` / `$$` / `$$$` tiers only)  

---

## 10. Related docs

| Doc | Use when |
|-----|----------|
| [`GLOSSARY.md`](./GLOSSARY.md) | Naming (Snap, Fork it!, content ladder, …) |
| [`plan/MVP-PLAN.md`](./plan/MVP-PLAN.md) | Original phased plan |
| [`adr/001`–`010`](./adr/) | Why decisions were made |
| [`grilling/DECISION-MAP.md`](./grilling/DECISION-MAP.md) | Locked product decisions + build checklist |
| [`supabase/README.md`](../supabase/README.md) | Migrations, secrets, deploy |

---

*When you add a new user-facing flow, add a short section here: what / why / key files.*
