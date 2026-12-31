-- English tags on the six saved recipes that kept tags in their own language (31 Dec 2026).
--
-- 20261231100000 cleared the tags of 31 recipes in languages the app isn't in, for fill-recipe-estimates to write them
-- again in English. 25 came back in English. Six came back in their own language once more, because the filler still
-- picked the language itself: a Ukrainian recipe and its Hub card, a Chinese recipe and its Hub card, a German card and
-- a Dutch card.
--
-- The filler is now told the language outright (tagLanguage in missingEstimates.ts), so this clears those six again.
-- MERGE ONLY AFTER that change is deployed: a deploy runs migrations before functions, and the sweep runs every 10
-- minutes.
--
-- By id: the rule that found the 31 also matches a French card whose tags are already English. Left alone if the cook
-- has set the tags by hand since (locked_fields).

do $$
declare
  v_cards integer;
  v_recipes integer;
begin
  update public.recipe_cards
  set tags = '{}', estimates_tried_at = null
  where id in (
      'f41d9334-52c0-449c-83aa-150b3202067e', -- de: Greek Gigantes
      '0ac22564-e673-40c7-878f-74866d6a3350', -- nl: Crispy gnocchi
      '46f95903-89b5-4cd3-847f-9d3cd98d32a5', -- uk: tuna and avocado wrap
      'f34d5dbd-8c53-4627-92f7-aba9571f8271'  -- zh: chicken and egg rice
    )
    and extraction_status = 'full'
    and lower(left(source_language, 2)) in ('de', 'nl', 'uk', 'zh');
  get diagnostics v_cards = row_count;

  update public.recipes
  set tags = '{}', estimates_tried_at = null
  where id in (
      '23d9a954-ecbe-4789-9ffc-9ebf0619c0a9', -- uk: tuna and avocado wrap
      '7d7ce502-9320-43b4-8cd1-bff34061b41e'  -- zh: chicken and egg rice
    )
    and extraction_status = 'full'
    and lower(left(source_language, 2)) in ('uk', 'zh')
    and not ('tags' = any (coalesce(locked_fields, '{}')));
  get diagnostics v_recipes = row_count;

  raise notice 'Tags cleared for an English refill: % Hub cards, % Library recipes', v_cards, v_recipes;
end;
$$;
