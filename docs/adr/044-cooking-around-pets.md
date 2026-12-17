# ADR 044: Cooking around pets: a warning, a remix, and treats of their own

**Status:** Accepted. A vet still has to confirm the food lists.
**Date:** 2026-12-17
**Deciders:** Yarden (product)

## Context

People share food with their dog or cat, and some everyday ingredients are dangerous for them. Yarden asked for a "dog-safe" tag and a remix (PIN-241). Homemade treats for pets also come into Pinch as ordinary recipes, and then turn up in meal plans and snack lists (PIN-243).

A rough keyword count on the Hub on 2026-12-17 found onion or garlic in about 64% of the recipes, and some risky food in about 80%.

## Decision

### The warning and the remixes (PIN-241)

- **A warning, not a "safe" tag.** "Not for dogs: onion, garlic" names only what was found. A word list can miss a food, and a wrong "safe" could kill a pet, so no recipe is ever called safe or friendly. A tag would also sit on only about one recipe in five.
- **Nothing found says only that** (added 2026-12-17). It used to show nothing, and a cook who had turned the warning on couldn't tell "checked" from "not checked". Now: "Nothing from our 'bad for dogs' list found", with what Pinch can miss and doesn't check (bones, raw dough, salt). It stays away when the list can't tell: an import that missed details, or ingredients in a language the lists don't have.
- **Off until the cook asks.** Pets are an optional question in onboarding and a choice in Settings → Recipe. A cook who picked a pet remix is offered it too. Someone who never says they have a pet sees no warning.
- **A pet is not a diet.** `pets` is in the kitchen profile, but it never changes a recipe. It isn't in what the AI is told about the cook, and "Make every recipe mine" ignores it. The people at the table still want the onion.
- **Word lists decide, not a model.** `shared/lib/petFoods.ts` has the foods in five languages, in the format of the avoid list, with more than 700 test cases in `petFoods.cases.json`. The check runs on the device, costs nothing and gives the same answer every time. The server has an exact copy (`remixPetFoods.ts`), and a test fails when the two differ.
- **Three levels.**
  - A food on the list is named, whatever the amount.
  - A product normally made with onion or garlic (pesto, curry paste) counts as having it.
  - A product that often has them, but not always (stock, ketchup, sausages), says "check the label".
- **"Dog-friendly" and "Cat-friendly" are remixes the cook picks.** The server checks each answer against the same lists, and stock has to say it has no onion or garlic. Cat-friendly also leaves out dairy. The remix says it is a small treat, not a meal, and to check each ingredient.

### What the lists leave out

- **Salt** is in nearly every recipe, so the warning would always show.
- **Raw yeast dough and bones** can't be told from an ingredient list: every loaf lists flour and yeast, and "chicken thighs" doesn't say whether the bone is in.
- **Avocado, nutmeg and nuts other than macadamias** are not a main danger in the amounts a recipe uses.
- **Dairy** upsets many cats but doesn't poison them, so it gives no warning.

The sources, the closer calls and the open questions are in [pet-foods-for-a-vet.md](../research/pet-foods-for-a-vet.md). **No vet has confirmed the lists yet.** Until one does, most of the closer calls go towards warning; avocado and cats does not.

### Treats for dogs and cats (PIN-243)

- **A treat is a label of its own.** `treat_for` on `recipe_cards` and `recipes` holds `dog`, `cat` or both. Null means food for people. It isn't a tag, a course or a diet: a treat has no diets and no courses, so nothing that picks by those can find it.
- **The database leaves treats out, not the apps.** `hub_cards_for_cook`, the count and the popular tags skip them, so app versions already on phones are covered. `hub_treats` is the only list that returns them.
- **Code that picks from the Library asks `isPetTreat`**: the meal plan, the event menu, "what can I cook" and "Make every recipe mine". A treat keeps its own number of pieces instead of the cook's servings.
- **More than one check says what is a treat.** The Hub's moderation model answers who the recipe is for. A recipe with no Hub card gets the label from the courses check. A word check keeps the card out of the Hub when the title or a tag says "for dogs" and the model says "for people".
- **A treat with a food that is bad for its pet gets no Hub card.** For cats that includes dairy.
- **One category for dogs and cats**, because there are too few good cat recipes for a shelf of their own. Inside it the cook can pick a pet. The apps and the website show the way to it from six treats on.
- **The public pages follow the same rules.** The category is at `/recipes/dog-and-cat-treats/`. The other categories, their photos and "More like this" have no treats. A treat's page says who it is for, has no calories or diet links, and claims no diet in its structured data. With peanut butter in a treat for dogs, it says to check for xylitol, as the apps do.

### Deploy order

Everything is in one pull request, but the parts go live at different moments. None of them waits for another:

1. **The database and the functions** deploy on merge. Until the first treats are imported, nothing looks different.
2. **The share Worker** has its own workflow and can go first. When the database answers that `treat_for` doesn't exist, the Worker asks again without it and keeps that page for one minute instead of an hour.
3. **The web app and the phone** don't filter on `treat_for`. The way to the treats stays hidden when `hub_treats` fails or returns fewer than six.
4. **The first treats are imported last**, when all of this is live. Imported earlier, they would be listed as food for people.

## Alternatives

- **A "dog-safe" tag.** Rejected: it promises something a word list can't know, and the cook would stop checking.
- **Asking a model about each recipe.** Rejected: it costs a call per recipe, can change its answer, and can't be reviewed by a vet line by line.
- **Showing the warning to everyone.** Rejected: it would be on most recipes, for people who have no pet.
- **Adding pets to the diets.** Rejected: auto-adapt, the meal plan and the Hub's filter would then change or hide the family's food.
- **A "pet treats" tag.** Rejected: tags are free text, change with edits, and every list would have to remember to skip it. Old app versions wouldn't.
- **A category each for dogs and cats.** Put off until there are enough good cat recipes.

## Consequences

- The warning reads the ingredient names only. It can miss a food with an unusual name, and it doesn't know amounts. The sheet says so: "Pinch can miss an ingredient. Always check yourself."
- A change after the vet's review goes in `petFoods.ts`, its cases, the server's copy and the vet document together. Cards already in the Hub aren't checked again by themselves.
- A new list of Hub recipes must leave treats out in SQL. New code that picks from the Library must ask `isPetTreat`.
- A treat that both model checks take for food, with nothing in its title or tags, is listed as food for people until someone corrects `treat_for`.
- A backup file keeps the label, and so does the phone storage of a guest.
