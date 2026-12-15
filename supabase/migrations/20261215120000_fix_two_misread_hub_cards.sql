-- PIN-231: two Hub recipes that Pinch misread in November 2026 get the recipe their page gives. The recipe check
-- (20261215080000_recipe_check_notes.sql) noted both, and both pages are complete, so the cards are fixed instead
-- of warning cooks about them:
--   * Greek Lentils and Rice (olivetomato.com) stopped after four steps, before the rice. It gets the page's five
--     steps, and the page's 2 servings instead of 1, with the calories and nutrition estimated again for those
--     amounts (1,002 kcal for both servings; the old 685 was too low for 1/2 cup each of lentils and rice and
--     2 tablespoons of oil). Its ingredients stay as they are.
--   * Thai Chicken Coconut Soup (thedomesticman.com) put every ingredient, the chicken and coconut milk included,
--     in a broth that is then strained and thrown away. The page lists them all under "Soup Base" and says to
--     combine "the soup base ingredients" and strain them, but adds the chicken, coconut milk, mushrooms, fish
--     sauce, lime juice and sugar after that. The first step now names only what goes into the broth. The
--     ingredients get the page's two parts, plus one for the chili oil from its notes.
-- Both pages were read again with the import on 15 December 2026, and the check found nothing to note.
--
-- A card is changed only while its steps are the ones that were read. Changing them clears the card's notes and its
-- translations (the recipe_cards triggers), for backfill-checks and backfill-translations to make again. Diets and
-- allergens stay: the foods are the same.
--
-- One cook saved the soup. That copy gets the card's recipe too, only while it still has, word for word, what the
-- import saved (the md5 is of those words) and isn't marked as the cook's own version, like
-- 20261215110000_restore_steps_in_saved_copies.sql.

do $$
declare
  v_ids uuid[];
begin
  update public.recipe_cards c
  set instructions = (
        select jsonb_agg(jsonb_build_object('step', s.position, 'text', s.value) order by s.position)
        from jsonb_array_elements_text($steps$[
      "Rinse the dry lentils, put them in a pot with water, and bring to a boil. Drain them and return them to the pot with about ¾ cup cold fresh water, the bay leaf, and rosemary. Simmer for about 15–20 minutes, until soft but not mushy. Drain and set aside.",
      "Heat the olive oil in a large deep pan or pot. Sauté the onions until translucent. Add the carrot and sauté for 2–3 minutes, then add the garlic and sauté for about 30 seconds.",
      "Add the rice and sauté for 2 minutes, until it is coated in olive oil. Add the lentils, salt, and pepper, and blend well.",
      "Add the tomato and about 1 cup water. Cover and simmer for about 15 minutes, until the rice is cooked and the water is absorbed. Add more hot water as needed.",
      "Remove from the heat and fluff with a fork. Sprinkle with chopped parsley. You may serve with feta cheese."
      ]$steps$::jsonb) with ordinality as s(value, position)
      ),
      appliances = '[{"key": "stovetop", "required": true, "steps": [1, 2, 3, 4], "origin": "source"}]'::jsonb,
      servings = 2,
      calories = 1002,
      nutrition = '{"protein_g": 34, "carbs_g": 150, "fat_g": 30}'::jsonb,
      updated_at = now()
  where c.public_slug = 'greek-lentils-and-rice-fakorizo-98c10e7ef6e1'
    and jsonb_array_length(c.instructions) = 4
    and c.instructions -> -1 ->> 'text' = $old$Add 1 diced carrot and sauté for 2–3 minutes. Add 2 minced garlic cloves and sauté for about 30 seconds.$old$;

  update public.recipe_cards c
  set instructions = (
        select jsonb_agg(jsonb_build_object('step', s.position, 'text', s.value) order by s.position)
        from jsonb_array_elements_text($steps$[
      "Combine the chicken stock, water, kaffir lime leaves, lemongrass, and galangal in a stockpot and bring to a boil over high heat. Reduce the heat to medium-low and gently simmer for 15 minutes to let the flavors marry.",
      "Strain the broth, discard the solids, and return the broth to the stockpot.",
      "Add the thinly sliced chicken breasts to the broth and bring to a simmer over medium heat. Reduce the heat to medium-low and simmer until just cooked through, about 4 minutes.",
      "Stir in the coconut milk and mushrooms. Simmer until the mushrooms are tender, about 2 minutes.",
      "Add the fish sauce, lime juice, and coconut palm sugar or honey. Taste and add sea salt and more fish sauce and lime juice if desired.",
      "Serve garnished with chopped cilantro and Thai Chili Oil.",
      "To make chili oil, add 1/2 tsp crushed red pepper or a couple chopped dried bird’s eye chiles to 2 tbsp avocado oil. Heat over low heat until the oil turns red, about 3 minutes. Be careful not to brown the chiles, or the oil will become bitter.",
      "If using shiitake mushrooms, remove the stems before cooking because they are too tough to eat."
      ]$steps$::jsonb) with ordinality as s(value, position)
      ),
      ingredients = $ingredients$[
      {"part": "Soup Base", "name": "chicken stock", "quantity": 4, "unit": "cups", "metric": {"quantity": 960, "unit": "ml"}, "spoons": {"quantity": 4, "unit": "cup"}},
      {"part": "Soup Base", "name": "water", "quantity": 2, "unit": "cups", "metric": {"quantity": 480, "unit": "ml"}, "spoons": {"quantity": 2, "unit": "cup"}},
      {"part": "Soup Base", "name": "fresh or dried kaffir lime leaves, roughly torn, or grated zest of 1 lime", "quantity": 6, "unit": "", "metric": {"quantity": 6, "unit": ""}, "spoons": {"quantity": 6, "unit": ""}},
      {"part": "Soup Base", "name": "lemongrass, white parts only, thinly sliced", "quantity": 2, "unit": "stalks", "metric": {"quantity": 2, "unit": "stalk"}, "spoons": {"quantity": 2, "unit": "stalk"}},
      {"part": "Soup Base", "name": "galangal or ginger, peeled and coarsely chopped", "quantity": 2, "unit": "inches", "metric": {"quantity": 5, "unit": "cm"}, "spoons": {"quantity": 2, "unit": "inches"}},
      {"part": "Soup Base", "name": "boneless, skinless chicken breasts (about 1 lb total), thinly sliced", "quantity": 2, "unit": "", "metric": {"quantity": 454, "unit": "g"}, "spoons": {"quantity": 2, "unit": ""}},
      {"part": "Soup Base", "name": "full-fat coconut milk", "quantity": 1, "unit": "(14 oz) can", "metric": {"quantity": 1, "unit": "can"}, "spoons": {"quantity": 1, "unit": "can"}},
      {"part": "Soup Base", "name": "mushrooms (straw, enoki, shiitake, oyster, or white)", "quantity": 6, "unit": "oz", "metric": {"quantity": 170, "unit": "g"}, "spoons": {"quantity": 6, "unit": "oz"}},
      {"part": "Soup Base", "name": "fish sauce", "quantity": 1, "unit": "tbsp", "metric": {"quantity": 15, "unit": "ml"}, "spoons": {"quantity": 1, "unit": "tbsp"}},
      {"part": "Soup Base", "name": "lime juice (from 1/2 lime)", "quantity": 1, "unit": "tbsp", "metric": {"quantity": 15, "unit": "ml"}, "spoons": {"quantity": 1, "unit": "tbsp"}},
      {"part": "Soup Base", "name": "coconut palm sugar or honey (optional)", "quantity": 1, "unit": "tsp", "metric": {"quantity": 4, "unit": "g"}, "spoons": {"quantity": 1, "unit": "tsp"}},
      {"part": "Soup Base", "name": "sea salt", "quantity": 1, "unit": "tsp (about; to taste)", "metric": {"quantity": 6, "unit": "g"}, "spoons": {"quantity": 1, "unit": "tsp"}},
      {"part": "To Garnish", "name": "fresh cilantro, stems included, chopped", "quantity": 1, "unit": "large handful", "metric": {"quantity": 1, "unit": "large handful"}, "spoons": {"quantity": 1, "unit": "large handful"}},
      {"part": "To Garnish", "name": "Thai Chili Oil", "quantity": 0, "unit": ""},
      {"part": "Chili Oil", "name": "crushed red pepper or chopped dried bird’s eye chiles", "quantity": 0.5, "unit": "tsp or a couple", "metric": {"quantity": 2, "unit": "g"}, "spoons": {"quantity": 0.5, "unit": "tsp"}},
      {"part": "Chili Oil", "name": "avocado oil", "quantity": 2, "unit": "tbsp", "metric": {"quantity": 30, "unit": "ml"}, "spoons": {"quantity": 2, "unit": "tbsp"}}
      ]$ingredients$::jsonb,
      appliances = '[{"key": "stovetop", "required": true, "steps": [1, 3, 4, 7], "origin": "source"}]'::jsonb,
      updated_at = now()
  where c.public_slug = 'thai-chicken-coconut-soup-tom-kha-gai-5403296654b2'
    and jsonb_array_length(c.instructions) = 6
    and c.instructions -> -1 ->> 'text' = $old$If using shiitake mushrooms, remove the stems before cooking; they are too tough to eat.$old$;

  with fixed as (
    update public.recipes r
    set ingredients = c.ingredients,
        instructions = c.instructions,
        appliances = c.appliances
    from public.recipe_cards c
    where c.canonical_key = public.recipe_card_canonical_key(r.platform, r.original_url)
      and c.public_slug = 'thai-chicken-coconut-soup-tom-kha-gai-5403296654b2'
      and jsonb_array_length(c.instructions) = 8
      and md5(public.recipe_words(r.ingredients, r.instructions)::text) = 'a24fe71e77bb93a036c8f3377f9b0cd4'
      and not r.own_version
    returning r.id
  )
  select array_agg(id) into v_ids from fixed;

  if v_ids is null then
    return;
  end if;

  -- The cook changed nothing, so this isn't "your version": recipes_mark_own_version can't tell.
  update public.recipes set own_version = false where id = any(v_ids);

  -- Its translations are of the old recipe. The card's new ones come with backfill-translations (target "recipes").
  delete from public.recipe_translations where recipe_id = any(v_ids);
end;
$$;
