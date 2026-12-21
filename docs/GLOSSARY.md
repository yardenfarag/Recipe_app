# Pinch Glossary

Canonical language for the Pinch recipe-snapping app. All specs, ADRs, and code comments should use these terms consistently.

## Core Concepts

**Snap**:
The act of sending a social-media video URL to Pinch so the app can extract a structured recipe from it.
_Avoid_: Scan, import, capture

**Snap screen**:
The tab where a user Snaps a URL, snaps a photo, or asks Pinch to guess a recipe.
_Avoid_: Add Recipe screen, Fork it!

**Recipe Library**:
The user's personal gallery of saved recipes: snapped, guessed, or written by hand.
_Avoid_: Cookbook, Collection, Feed

**Edit recipe**:
Changing a saved recipe by hand. It's free and never spends recipe credits. The edit stays private: it never changes the recipe's Hub card, and the recipe keeps where it came from.
_Avoid_: Manual remix, modify

**Made yours**:
The line on a recipe saying what Pinch fitted to this cook: servings, units, swaps, what's at home (ADR 039). "Make it mine" is the button that adapts one recipe.
_Avoid_: Personalized, safe for you

**Your version**:
A saved recipe whose words changed since it was saved: adapted, remixed, swapped or edited. Marked on its Library card.
_Avoid_: Modified, custom recipe

**Recipe note**:
A line on a recipe saying what looks wrong in it ("The recipe doesn't say how hot the oven should be"), found while it was imported. "Got it" puts it away (ADR 040). Not the **cook note**, which the cook writes.
_Avoid_: Error, warning, verified

**AI label**:
A platform's own mark that a post was made with AI. Pinch shows "Made with AI" on the recipe and says which platform labelled it (ADR 041). Not the **AI image** mark, which is on a picture Pinch drew.
_Avoid_: Fake, not real, AI recipe

**Pet warning**:
The line on a recipe naming the foods in it that are bad for the cook's dog or cat ("Not for dogs: onion, garlic"). Shown only to a cook who said they have that pet. When nothing is found it says only that, and what Pinch doesn't check (ADR 044).
_Avoid_: Dog-safe, pet-safe, "safe for pets", pet diet

**Check the label**:
The softer line for a bought product that often has onion or garlic, but not always (stock, ketchup, sausages).
_Avoid_: Possible danger, may be toxic

**Dog-friendly, Cat-friendly**:
Two remixes that leave out what is bad for that pet, so a cook can share a little of the dish (`dog_friendly`, `cat_friendly`). Still food for people. Not a diet, and not a **pet treat**.
_Avoid_: Dog-safe, cat-safe, pet food

**Pet treat**:
A recipe made for a dog or a cat, not for people (`treat_for`). It has its own list in the Hub, "Treats for dogs and cats", and never appears in a meal plan, an event menu or the other Hub lists. In the app, say "treat" and who it is for ("For dogs").
_Avoid_: Pet food, pet recipe, pet snack

**Write a recipe**:
Typing a recipe in from scratch, with no URL, photo or AI guess. The result is a **written recipe**: it has no source and never appears in the Hub. Free, like Edit recipe.
_Avoid_: Add recipe, manual import, create

**Extraction**:
The AI pipeline that converts raw social-media content (description, transcript, comments) into a structured recipe JSON object.
_Avoid_: Parsing, scraping (use "scraping" only for the server-side content-fetch step)

**Content ladder**:
The order the Edge Function tries sources in: all text first (description, top comments, captions) in one model call, then the video only if the text gave a partial recipe.
_Avoid_: Scrape order, fetch pipeline

**Guess the recipe**:
The Snap mode that writes a likely recipe for a dish from a photo or link that has no written recipe (`invent-recipe`, ADR 014).
_Avoid_: Invent (in user-facing text)

**Content gate**:
The first, free model call on a Snap or Guess. It decides whether the input is food (`kind`) and names the dish (`dish_guess`). Non-food is rejected here with no charge.
_Avoid_: Classifier, filter

**Clarifying question**:
A short multiple-choice question Pinch asks before writing a recipe: before guessing from a photo when the dish is unclear and the candidates would make different recipes (ADR 035), or when an Ask Pinch ask is too open, goes against itself or goes against the cook's kitchen settings (ADR 045). At most 3, each with "Other" and a skip ("Just guess", "Surprise me"). Asking is free.
_Avoid_: Follow-up, quiz

**Ask Pinch**:
The way to add a recipe by typing what you want ("creamy mushroom pasta for 4"). Pinch reads the **ask**, may ask a few questions, looks at popular versions on the web, and writes a new recipe with an image (PIN-65). On the web it looks like a conversation; the phone doesn't have it yet. Signed-in only.
_Avoid_: Prompt, chat, generate

**Ask**:
The text a user types into Ask Pinch, at most 500 characters. A word for us, not for the app: on screen it is a message.
_Avoid_: Prompt, query, request (in user-facing text)

**Brief**:
What Pinch reads out of an ask before writing the recipe: the dish or idea, constraints mapped to Pinch's diets, allergens and appliances, and a search query. The server builds it again on every call and never takes it from the app. See ADR 045.
_Avoid_: Spec, parsed prompt

**Appliance**:
A piece of kitchen equipment a recipe uses, from the fixed **appliance catalog**: machines (oven, blender, stand mixer…) and tools that change the result (mortar and pestle, meat thermometer, kitchen scale…). Everyday basics (knife, pot, bowl) are never listed. Each one on a recipe is **required** (no workaround) or **optional** (shown under "Makes it better", with a **benefit** and a workaround), and points to the step that uses it. A recipe's appliance list is either "not analysed" (older recipes; nothing shown) or a list, which may be empty. See ADR 017.
_Avoid_: Gadgets, equipment (in code)

**Benefit**:
Why an optional appliance is worth using, from a fixed list (richer flavor, smoother texture, juicier meat, crispier…). Shown next to optional appliances.
_Avoid_: Reason, note

**Pinch tip**:
An optional appliance the source didn't mention, suggested by Pinch because it improves the result (e.g. a meat thermometer for steak). Always labelled as a tip. Whether tips are switched on is a product decision (ADR 017).
_Avoid_: Recommendation, suggestion (in UI copy)

**Partial result**:
An extraction outcome where some recipe fields are present (e.g. ingredients but no steps). Shown with an incomplete banner; still saveable.
_Avoid_: Incomplete recipe, half extraction

## Recipe Data

**Ingredient**:
A single recipe component with a name, quantity, and unit. Stored as JSONB in Supabase.
_Avoid_: Item, component

**Part**:
A section of a recipe with its own ingredients, such as "For the sauce". Each ingredient carries its part's heading, and every part lists all it needs, so the same ingredient can appear in two parts. A recipe with one plain list has no parts. In the apps a part is shown as a heading. When the source lists an ingredient twice without headings, Pinch works the parts out from the recipe; where there are none, the repeat is shown under the first amount, never added up.
_Avoid_: Group, section, component

**Serving scale**:
Client-side logic that recalculates ingredient quantities when the user changes the number of servings. Not an AI concern.
_Avoid_: Portion resize, multiplier

**Substitution**:
An AI-suggested alternative ingredient when the user doesn't have the original. Triggered on demand per ingredient via a full-screen modal.
_Avoid_: Swap, replacement (acceptable in UI copy, not in code identifiers)

**Substitution modal**:
The full-screen view showing 2–3 AI alternatives with quantities and a "why this works" note. Opened from the Swap button on an ingredient row.
_Avoid_: Swap sheet, replace dialog

**Effort level**:
One of `Easy`, `Medium`, or `Hard` — an AI-estimated cooking difficulty rating.
_Avoid_: Difficulty, complexity

**Cost estimate**:
A 1–3 tier rating stored as `$`, `$$`, or `$$$` in the database. Display is localized by device region (e.g. `₪₪` for Israeli users). Not a precise dollar amount.
_Avoid_: Price, budget

## Technical

**Edge Function**:
A Supabase serverless function that handles URL scraping and AI model calls (through OpenRouter, one model per task; ADR 015). Keeps API keys off the client.
_Avoid_: Backend, server (use those in conversation; "Edge Function" in architecture docs)

**Development build**:
A custom native binary (via EAS Build or `expo run`) required for features like the native Share Sheet target. Cannot run in Expo Go.
_Avoid_: Custom build, dev client (dev client is the JS side; dev build is the native binary)

**Expo Go**:
The pre-built Expo sandbox app for rapid JS iteration. Sufficient for MVP screens, auth, and paste-URL flow.
_Avoid_: Expo app, simulator

**Guest extract**:
An extraction run without an account (up to 3 per install). Guests cannot save; sign-up is required to keep recipes.
_Avoid_: Anonymous recipe, temp save

**Extract quota**:
Signed-in users get 10 free extracts per UTC calendar month, then spend purchased recipe credits (Pinch Plus is retired). Guests can't extract.
_Avoid_: Free trial, save quota

## Platforms

**Platform stage**:
A rollout phase for URL extraction support. Order: YouTube (2a) → Instagram (2b) → TikTok (2c).
_Avoid_: Phase, sprint

**Coming soon state**:
The UX shown when a user Snaps a URL from a platform not yet supported — clear message, no fake data.
_Avoid_: Error screen, unsupported error

**Task model**:
The AI model a task `kind` runs on, set in `TASK_MODELS` (`supabase/functions/_shared/llm/llmClient.ts`) with a fallback and a reasoning effort. Override one task with the `OPENROUTER_MODEL_<KIND>` secret (ADR 015).
_Avoid_: Tier (the old fast/standard split)

## In-app messages

**In-app message**:
A popup, banner or full-screen notice an admin sends to signed-in users from Settings → Admin → Messages, with no app release (ADR 023). It targets users by ID, plan, platform, language and app version.
_Avoid_: Notification (that is a push notification, which this is not), announcement (one kind of message), popup (one way of showing it)

**Way of showing** (`presentation`):
How a message appears: `alert` (the system alert on iOS and Android), `sheet` (a page sheet), `banner` (a strip at the top or bottom of the tabs) or `fullscreen`. On web the alert is a centred card and the banner sits in the content column beside the sidebar.
_Avoid_: Style, type, layout

**Tone**:
The mood of a message: info, success, warning or critical. It sets the icon colour and the main button colour.
_Avoid_: Severity, level

**Required message**:
A message that cannot be closed. It is always full screen, always has a store button, ignores how often and how many times, and comes back until the user no longer matches its targeting, which is what an update does.
_Avoid_: Forced update, blocking message

**Update prompt**:
A message with a store button and a "below version X" targeting rule (`maxAppVersion`, exclusive), so only users on older versions see it. A required message is the strict form.
_Avoid_: Update banner (a banner is one way of showing it)

**Receipt**:
The record of one user and one message: how many times it was seen, when it was dismissed, and when and which button was tapped. The admin screen's Seen, Dismissed and Clicked counts come from receipts.
_Avoid_: Impression, read state

**Send to me only**:
The composer's test button. It saves a separate live copy of the message that targets only the admin's own account, with no start or end time, so the admin sees it first. Stop it from the list afterwards.
_Avoid_: Preview (the preview in the composer shows words only, not the real thing)

## Pinchat

**Pinchat**:
The cooking assistant on a recipe (ADR 046, PIN-245). It knows the recipe, the cook's kitchen settings and the current step, answers questions and looks at photos. It only answers: it never changes anything. The name is a working name kept in one constant; in code the feature is "recipe chat" (`recipe-chat`, `recipe_chat_*`, `recipeChat`). Not **Ask Pinch**, which writes a new recipe from an ask.
_Avoid_: Chatbot, AI chef, bot, "the AI"; "Pinch" alone for the assistant

**Question**:
What a cook sends Pinchat: up to 500 characters, with or without one photo. It is what the daily limit counts (20 a day, 10 with a photo). Not an **ask**, which is Ask Pinch's.
_Avoid_: Prompt, message (the conversation has messages: questions and answers), query

**Answer**:
What Pinchat sends back, sentence by sentence. Every sentence is checked by code before it is sent.
_Avoid_: Response, reply, completion

**Fixed text**:
A text we wrote, shown in place of an AI answer: an emergency (allergic reaction, choking, burn, kitchen fire), home canning, wild mushrooms, a photo that isn't cooking, a photo too dark or blurry, a question that isn't about cooking. It lives in the language files under `recipeChat.fixed`.
_Avoid_: Canned response, template, refusal (only some of them refuse)

**The check**:
The small model that reads a question and its photo while the answer is being written, and decides whether a fixed text is shown instead. A second opinion that never sees the recipe's steps. Not the import's **food gate** (`contentGate.ts`), which asks whether something can become a recipe.
_Avoid_: Gate, moderation, guardrail, filter

**Sentence check**:
The code that reads each sentence of an answer before it is sent: no links, no pieces of the prompt, no "it's safe to eat" about meat, fish, eggs or leftovers in a photo. It also finds the foods for the **avoid warning**.
_Avoid_: Output filter, post-processing

**Avoid warning** (in Pinchat):
The line above an answer that mentions a food on the cook's allergy list. Found by the avoid list's word lists, not by the model. It says "mentions", never "contains" or "safe".
_Avoid_: Allergen alert, "safe for you"

**Suggested question**:
One of a few questions written for a recipe by a cheap model, from the recipe alone, and shown to everyone who opens Pinchat on it. Until they arrive, three general ones show.
_Avoid_: Prompt suggestion, starter, quick reply

**Ticket**:
The sealed value at the end of each answer that lets the cook who got it vote on it or report it. The server keeps no answers, so the ticket is the proof that there was one.
_Avoid_: Token (that is a recipe credit's old name, and a share link's), answer id

**Pass**:
The sealed value that comes with each sentence of an answer and lets the cook who got it have that one sentence read aloud in Pinchat's voice, before the answer is whole. Not a **ticket**: it can't be voted or reported with, and it is not kept on the device.
_Avoid_: Token, sentence ticket, voice key

**Pinchat's voice**:
The voice an answer is read in on the web: one chosen voice per language, made by a voice service from the answer's text. Not the **device's voice**, which is the browser's or phone's own and reads cook mode's steps, fixed texts, and answers when Pinchat's voice can't be had.
_Avoid_: TTS, the AI voice, narrator

**Report** (in Pinchat):
One question and its answer that a cook sent us on purpose, with the photo only if they ticked the box. Shown on the admin Pinchat page and deleted after 90 days. The only way a question ever reaches our database.
_Avoid_: Flag, feedback (that is the thumbs), complaint
