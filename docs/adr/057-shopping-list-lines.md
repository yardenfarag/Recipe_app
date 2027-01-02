# ADR 057: The shopping list shows one line for each thing to buy

**Status:** Proposed (PIN-257)
**Date:** 2027-01-02
**Deciders:** Yarden (the rules), Claude (how)

## Context

A list made from a few recipes had "Fine sea salt", "finely ground sea salt" and "Salt, for taste" on three lines, cooking instructions in the names, amounts like "2 to coat", and English names in a Hebrew app. Lines were combined only when the name and the unit were the same letter for letter. That also rewrote the saved row, so nothing could be taken apart again, and it unticked food that was already bought.

## Decision

**Rows are saved as they were added. Lines are made when the list is shown** (`shared/lib/shopping/lines.ts`, the same for both apps). Nothing is lost, the rules can improve without touching anyone's list, and an app from before this still works on the same rows.

**What goes on one line** is decided by word lists in five languages (`foods.ts`), not by a model. A name that isn't there only matches itself.

| | Example | |
| --- | --- | --- |
| Same food, other wording or preparation | "onion, diced", "onion" | one line |
| One loose name and one specific | "salt", "fine sea salt" | one line with the specific name, if there is only one it could be |
| Two kinds | "red onion", "onion" | two lines, with "Combine" |
| Different foods | "coconut milk", "milk" | two lines |
| Ticked already | | the new one gets a fresh line |
| Not sure | "butter or oil", "chopped tomatoes" | two lines |

Only words on the lists are left out of a name. "Gluten-free", "vegan", "ground", "canned" and "smoked" are not on them, so they always stay and always keep two lines apart.

**The cook's own choice is saved** in `shopping_list_items.line_group`: empty (the app decides), `separate` ("Keep separate"), or a value that rows share ("Combine"). It belongs to the household, like the row. A new row of a food that is kept separate is marked separate too.

**A change to a line is one change to all its rows**, in one request where it can be (`shoppingListStore.ts`, ADR 037). A new amount for a line goes on one row and is cleared from the others.

**Amounts add up only when the units do.** Otherwise both show: "2 + 200 g".

**Names in the app's language come from translations already saved** with the recipes (`recipeNames.ts`). Without one, the original shows. What the cook typed is never changed. No model is asked, so it costs nothing and, on the phone, works offline.

## Options we didn't take

- **Combining the saved rows.** One wrong match would lose a cook's line for good.
- **Asking a model which foods are the same.** It costs money for every list, needs a connection, and can put an allergy food on the wrong line.
- **Keeping the choice on the device.** The other people in the household would see other lines.
- **Translating single names.** The same: a running cost, for names that a saved translation mostly has.

## Consequences

- A food that isn't on the lists stays on two lines when two recipes write it differently. To fix one, add it to `foods.ts` with a test.
- "Keep separate" lasts as long as a row of that food is on the list. Once they are all cleared, the food starts afresh.
- Someone else's recipes can't be read, so their rows in a shared list show the name they were saved with.
- The event list (ADR 038) still adds up its own lines, with its own rules, and leaves the same words out of a name (PIN-267). What it sends is then combined here.
