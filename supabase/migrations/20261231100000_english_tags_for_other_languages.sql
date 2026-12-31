-- English tags on the saved recipes in languages the app isn't in (31 Dec 2026).
--
-- Yarden's decision of 30 Dec 2026: a recipe in Turkish, French, Italian, Dutch, Korean… has English tags. The app's
-- readers, the meal plan and the lists on pinch-app.io/recipes know the words of English, Hebrew, Spanish, Russian and
-- Arabic only. New imports do that already (withoutOtherLanguageTags in missingEstimates.ts). Most saved recipes in
-- those languages have English tags too; 14 Library recipes and 17 Hub cards have tags in their own language
-- ("plat principal, mijoté", "hoofdgerecht, kip").
--
-- This clears those tags. fill-recipe-estimates sees a recipe without tags and writes them again, in English for these
-- languages (TAG_LANGUAGE_RULE in recipeExtraction.ts), on its next run or two. Until then a cleared Hub card is in no
-- tag-based list on pinch-app.io/recipes.
--
-- Which tags count as not English: fewer than two of them are common English tag words. A recipe caught by mistake
-- only gets new English tags.
--
-- Left alone: tags the cook set by hand (locked_fields), recipes Ask Pinch wrote and treats for pets (the sweep fills
-- no tags for those: tagsLeftOut in missingEstimates.ts), and recipes whose language isn't known.

create function pg_temp.tags_not_english(p_language text, p_tags text[])
returns boolean
language sql
immutable
as $$
  select cardinality(p_tags) > 0
    and lower(left(p_language, 2)) not in ('en', 'he', 'es', 'ru', 'ar')
    and (
      select count(distinct tag) from unnest(p_tags) as tag
      where tag = any (array[
        'dinner', 'lunch', 'breakfast', 'main course', 'main dish', 'side dish', 'appetizer', 'dessert', 'snack',
        'baked', 'fried', 'pan-fried', 'grilled', 'roasted', 'stovetop', 'no-bake', 'one-pot', 'stir-fry',
        'chicken', 'beef', 'soup', 'salad', 'bread', 'cake', 'cookies', 'pasta', 'rice', 'vegetarian', 'spicy',
        'easy', 'quick', 'healthy',
        'italian', 'mexican', 'spanish', 'french', 'german', 'turkish', 'korean', 'american', 'asian', 'middle eastern'
      ])
    ) < 2;
$$;

do $$
declare
  v_cards integer;
  v_recipes integer;
begin
  update public.recipe_cards
  set tags = '{}', estimates_tried_at = null
  where extraction_status = 'full'
    and coalesce(cardinality(treat_for), 0) = 0
    and pg_temp.tags_not_english(source_language, tags);
  get diagnostics v_cards = row_count;

  update public.recipes
  set tags = '{}', estimates_tried_at = null
  where extraction_status = 'full'
    and inspired_by is null
    and coalesce(cardinality(treat_for), 0) = 0
    and not ('tags' = any (coalesce(locked_fields, '{}')))
    and pg_temp.tags_not_english(source_language, tags);
  get diagnostics v_recipes = row_count;

  raise notice 'Tags in another language cleared for an English refill: % Hub cards, % Library recipes', v_cards, v_recipes;
end;
$$;

drop function pg_temp.tags_not_english(text, text[]);
