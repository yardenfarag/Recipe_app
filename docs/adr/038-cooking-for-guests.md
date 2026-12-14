# ADR 038: Cooking for guests: an event, its menu, one shopping list

**Status:** Accepted
**Date:** 2026-12-13
**Deciders:** Yarden (product)

## Context

A host wants to know what to cook for eight people when one is allergic to nuts and one is vegan, what to buy, and how to tell the guests (PIN-223). Pinch already has the recipes, what they contain (PIN-180) and the courses they suit (PIN-224). The cooking timeline is a later step with its own ticket. Guests bringing dishes is PIN-222.

## Decision

- **Rules pick the menu, not a model.** `shared/lib/events/menu.ts` chooses from the host's Library and the Hub, in the app. It costs nothing, answers at once and can be tested. Both apps run the same code.
- **An allergy or diet is never loosened.** When nothing fits, the course stays short and the page says so. A recipe nobody has checked counts as unknown, and Pinch doesn't pick it. The host can still add it, and the dish then says "Not checked for". The wording never calls a recipe safe.
- **Library recipes are checked through their Hub recipe.** They have no allergen label of their own. `event_recipe_allergens()` gives the Hub recipe's label only while the ingredients are still the same.
- **A need is for everyone or for some guests.** For everyone, every dish fits. For some, every course has something for them, and that dish is scaled for them.
- **Amounts go up in half recipes** (`amounts.ts`). Baking that can't be halved is made whole, twice if needed.
- **The list is worked out from the menu each time it is opened.** Nothing is stored until the host sends it to the shopping list. Dishes sent are marked with how much was sent (`event_dishes.listed_at`, `listed_times`). A later visit offers only new dishes, and only the difference when more guests come.
- **Dishes from the Hub are not saved to the Library.** A menu of ten dishes would fill it with recipes the host never chose.
- **Sharing gives guests the menu only.** Never how many they are or what they can't eat. The picture is drawn on a canvas from a spec that has no field for either. The link goes through the `event-share` function, which names its columns and reads neither.
- **The link shows the event as it is now,** unlike a shared recipe, which is a copy. One event has one link. Deleting the event turns it off.
- **Guests read the link in the browser** at `pinch-app.io/m/<token>`, from the share Worker (ADR 031). It asks for no account and isn't indexed. The phone app has the same page (`src/app/m/[token].tsx`).

## The picture on the phone

React Native has no canvas. `shared/lib/picture/menuPicture.ts` therefore stands alone, with no imports of values. `npm run picture:script` turns it into `src/lib/picture/pictureScript.generated.ts`, which a hidden WebView runs. So both apps make the same picture, and nothing native is added. A test fails when the generated file is behind.

## Opening the link in the app

- Android: the filter for `/m/` is in `app.json`, so it needs a new build.
- iOS: `/m/*` is **not yet** in the Worker's `apple-app-site-association`. Installed versions without the page would open on an error. Add it to `workers/share-page/src/appLinks.ts` once a version with the page is in the App Store.

Until then the link opens in the browser everywhere, which is complete on its own.

## Consequences

- The tap log must not say which allergy or diet was picked. It is health information, so every choice logs the same id (`events.need.allergy`). `product_events` gets counts only: `event_created`, `event_menu_made`, `event_list_made`, `event_shared`.
- A typed allergy ("kiwi") can only be looked for in the ingredient names, in the app's language. A recipe without a translation counts as not checked. The page tells the host to check each recipe.
- What the host's own recipes contain is read again for every pick, never kept: they may have edited one since.
- The menu depends on the Hub's labels. If one course has few recipes for a diet, the fix is more Hub recipes.
