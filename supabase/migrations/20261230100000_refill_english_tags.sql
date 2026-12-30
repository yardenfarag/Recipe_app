-- English tags on recipes written in another language (30 Dec 2026).
--
-- The tag rule in the prompts named no language and its only example was English, so about half of the Hebrew, Russian
-- and Arabic recipes, and many Turkish, Spanish and French ones, were saved with tags like "dessert, cake, baked":
-- 139 Library recipes and 95 Hub cards. The rule now asks for the recipe's own language (TAG_RULES in
-- recipeExtraction.ts).
--
-- This clears those tags. fill-recipe-estimates sees a recipe without tags and writes them again, about 20 recipes and
-- 20 cards every 10 minutes, so all are back within about an hour and a quarter. Until then a cleared Hub card is in no
-- tag-based list on pinch-app.io/recipes.
--
-- Run it only after the new rule is deployed: the old one would write English tags again.
--
-- Which tags count as English:
--   - every tag is plain ASCII, and
--   - the recipe's language isn't written in Latin letters (Hebrew, Arabic, Russian…), or at least two of the tags are
--     English words that the Latin-letter languages here don't share ("dinner", "baked", "chicken").
-- A recipe caught by mistake only gets new tags in its own language.
--
-- Left alone: tags the cook set by hand (locked_fields), recipes Ask Pinch wrote and treats for pets (the sweep fills
-- no tags for those: tagsLeftOut in missingEstimates.ts), and recipes whose language isn't known.

create function pg_temp.tags_look_english(p_language text, p_tags text[])
returns boolean
language sql
immutable
as $$
  select cardinality(p_tags) > 0
    and p_language is not null
    and lower(left(p_language, 2)) <> 'en'
    and not exists (select 1 from unnest(p_tags) as tag where tag !~ '^[ -~]+$')
    and (
      lower(left(p_language, 2)) in ('he', 'yi', 'ar', 'fa', 'ur', 'ru', 'uk', 'bg', 'el', 'ka', 'hy', 'hi', 'th', 'ko', 'ja', 'zh')
      or (
        select count(distinct tag) from unnest(p_tags) as tag
        where tag = any (array[
          'dinner', 'lunch', 'breakfast', 'main course', 'main dish', 'side dish', 'appetizer',
          'baked', 'fried', 'pan-fried', 'grilled', 'roasted', 'stovetop', 'no-bake', 'one-pot',
          'chicken', 'beef', 'soup', 'salad', 'bread', 'vegetarian', 'easy', 'quick', 'healthy',
          'italian', 'mexican', 'spanish', 'french', 'german', 'turkish', 'american', 'asian', 'middle eastern'
        ])
      ) >= 2
    );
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
    and pg_temp.tags_look_english(source_language, tags);
  get diagnostics v_cards = row_count;

  update public.recipes
  set tags = '{}', estimates_tried_at = null
  where extraction_status = 'full'
    and inspired_by is null
    and coalesce(cardinality(treat_for), 0) = 0
    and not ('tags' = any (coalesce(locked_fields, '{}')))
    and pg_temp.tags_look_english(source_language, tags);
  get diagnostics v_recipes = row_count;

  raise notice 'English tags cleared for a refill: % Hub cards, % Library recipes', v_cards, v_recipes;
end;
$$;

drop function pg_temp.tags_look_english(text, text[]);
