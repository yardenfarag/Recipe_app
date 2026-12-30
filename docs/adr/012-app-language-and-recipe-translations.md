# ADR 012: App language + recipe translation cache

**Status:** Accepted  
**Date:** 2026-07-26  
**Deciders:** Yarden (product)

## Context

Users need the app and recipes in their language (English, Spanish, Hebrew, Russian, Arabic). Device locale should set a sensible default; Settings must allow overrides. Existing Gemini `translate-recipe` is free of extract quota and already supports these languages plus German/French for one-off recipe translation.

Previously, applying a translation could overwrite canonical `recipes` columns via `onContentChange`, destroying the source text.

## Decision

### Preference

- Local AsyncStorage key `pinch:appLanguage` (`en | es | he | ru | ar`)
- Default from `expo-localization` `getLocales()[0].languageCode`; unsupported → `en`
- Same preference drives UI catalogs (i18next) and automatic recipe display language
- German/French remain available only in the per-recipe translate modal (no UI catalogs)

### Canonical vs cache

- `recipes.title` / `ingredients` / `instructions` stay in the **source** language
- `recipes.source_language` records that language (default `en` for Gemini extract)
- `recipe_translations` stores overlays per `(recipe_id, language_code)` with RLS matching recipe ownership
- Guest recipes store overlays in an in-memory/AsyncStorage `translations` map
- Remix / swap / content edits update canonical fields and **invalidate** translation caches
- A remix or swap made while a translation is showing changes that translation, so it becomes the canonical text: title, ingredients and steps are saved in its language and `source_language` is set to it in the same write (PIN-187, both apps). "Revert to original" saves the original's language back with its text

### When we translate

1. **Eager:** after extract/preview display, and again at save if preferred ≠ source and no overlay yet
2. **Lazy:** on open of an existing recipe if cache miss
3. Soft-fail to source language with an alert; manual modal can retry
4. Translate remains free of product extract quota (`tokensCharged: 0`)
5. **In the background, after an extraction** (PIN-77): a Hub card is translated into every app language, for every reader. A recipe only its cook reads (they don't share, or their text differs from the card's) is translated into their app language alone, and not at all when it is written in it (PIN-205). The apps send theirs as `app_language` with `extract-recipe`; a build that doesn't send one still gets every language. Another language later falls under 2
6. **In the background, after a kitchen auto-apply in a batch import** (PIN-218): the adapted text is what gets saved, and the translation from 5 is of the text before it. The app sends `translate_to` with `transform-recipe`, which translates the adapted recipe after answering. Snap doesn't ask for this: it translates the adapted recipe itself, under 7
7. **Inside a Snap, before the recipe opens** (PIN-252, Yarden 2026-12-30). A cook used to watch the Snap wait finish and a second wait, for the translation, begin on the recipe's page. Now there is one wait:
   - The app sends `wait_for_translation` with `app_language`. `extract-recipe` then translates the recipe into that language with the model for waiting cooks (`translate`, as in 2), while the finishing touches run, and answers with it in `translation`. It keeps the translation for the saved copy before it answers, so the copy has it the moment it is saved. The step in 5 reuses it instead of translating that language again.
   - A translation that fails or runs out of time never fails the import: the answer says so (`translation.status: "failed"`), the recipe opens in its own language with the usual message, and its page doesn't try again by itself. The Translate button still does.
   - Before opening the recipe, the app checks that the saved copy has the translation (`shared/lib/translateImported.ts`). When it doesn't, it translates there, still on the Snap wait: an adapted recipe (the app doesn't send `wait_for_translation` when the cook's kitchen is applied to new recipes, as the words change after the import), or a server from before this change.
   - Only a signed-in cook's Snap of a link, photo or PDF asks for this. A build that doesn't ask gets the same answer as before

### What the translator is given and writes (PIN-205)

- It writes back only names, units, step texts and each line's index, which shows a dropped or moved line. Amounts and step numbers come from the source
- **Glossary** (`translationGlossary.ts`): hand-written terms a literal translation gets wrong
- **Ingredient bank** (`ingredient_translation_bank`): how the Hub's translated recipes usually name an ingredient, given as a hint beside it. Keyed by name, languages and the form of the amount it follows ("2 cloves", "measured"), because the words change with it. An entry is used once three Hub recipes have it and at least half agree. Rebuilt every night. To correct one, set its `review` in the Supabase dashboard: `approved` (and fix `target_name` if needed) or `rejected`; the rebuild never changes a reviewed row
- `translate` (a cook waits) runs on GPT-6.2 Sol, `translate_background` on GPT-6.1 Terra. The numbers are beside each in `llmClient.ts`

### RTL

- Recipe body RTL already follows active recipe language (`he` / `ar`)
- App chrome RTL via `I18nManager` when preferred language is `he` or `ar`; Settings prompts reload when crossing LTR/RTL boundary

## Consequences

### Positive

- Source recipes remain recoverable
- Reopening a recipe in the same language is free (cache hit)
- One Settings control for UI + recipes

### Negative / Trade-offs

- First open in a new language costs a Gemini call and a short wait
- Full native RTL may require app reload
- Library titles show translated title only after a cache exists for that language
