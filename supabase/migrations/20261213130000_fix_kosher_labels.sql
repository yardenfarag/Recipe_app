-- Takes the kosher and halal labels off recipes that aren't. The diets check (recipeDiets.ts) answered each diet and
-- each food on its own, so a pork stew could be "contains pork" and "kosher" at once, and chicken in butter was
-- kosher. New recipes can't get that answer any more (withoutContradictions); this corrects the stored ones.
--
-- Labels are only taken away, never added, so running it again changes nothing. It leaves updated_at alone: the
-- recipes themselves didn't change.

-- Whether an ingredient's name has one of these words. Names that say it is a substitute ("turkey bacon", "vegan
-- marshmallows") don't count.
create function pg_temp.has_ingredient(p_ingredients jsonb, p_words text)
returns boolean
language sql
immutable
as $$
  select exists (
    select 1
    from jsonb_array_elements(case when jsonb_typeof(p_ingredients) = 'array' then p_ingredients else '[]'::jsonb end) as item
    where item ->> 'name' ~* p_words
      and item ->> 'name' !~* '(turkey|beef|chicken|vegan|vegetarian|plant|kosher|halal|tempeh|coconut|הודו|טבעוני|כשר)'
  );
$$;

-- Hub cards: the foods found by the same check, then the names.
update public.recipe_cards
set diets = array_remove(diets, 'kosher')
where 'kosher' = any (diets)
  and (
    coalesce(contains, '{}') && array['pork', 'shellfish']
    -- Meat with dairy. A recipe that isn't pescatarian has meat or poultry in it.
    or ('milk' = any (coalesce(contains, '{}')) and not 'pescatarian' = any (diets))
    or (not 'pescatarian' = any (diets) and pg_temp.has_ingredient(ingredients, '\mghee\M'))
    or pg_temp.has_ingredient(ingredients, '(\m(pork|bacon|ham|prosciutto|pancetta|lard|gelatine?|marshmallows?)\M|חזיר|בייקון|ג[''׳]לטין|מרשמלו)')
    -- Pepperoni of any kind, turkey too, on a recipe with dairy.
    or ('milk' = any (coalesce(contains, '{}')) and ingredients::text ~* '\mpepperoni\M')
  );

update public.recipe_cards
set diets = array_remove(diets, 'halal')
where 'halal' = any (diets)
  and (
    'pork' = any (coalesce(contains, '{}'))
    or pg_temp.has_ingredient(ingredients, '(\m(lard|gelatine?|marshmallows?)\M|ג[''׳]לטין|מרשמלו|желатин)')
  );

-- Library recipes. A copy of a Hub recipe (the same ingredients) follows its card, corrected above. The others don't
-- store the foods, so "not pescatarian and not dairy-free" stands for meat with dairy. That can take the label off a
-- recipe that deserved it, which is the safe mistake here.
update public.recipes
set diets = array_remove(diets, 'kosher')
where 'kosher' = any (diets)
  and (
    public.recipe_ingredient_key(ingredients) in (
      select public.recipe_ingredient_key(card.ingredients)
      from public.recipe_cards as card
      where card.contains is not null and not 'kosher' = any (card.diets)
    )
    or not diets && array['pescatarian', 'dairy_free']
    or pg_temp.has_ingredient(
      ingredients,
      '(\m(pork|bacon|ham|prosciutto|pancetta|chorizo|lard|gelatine?|marshmallows?|shrimps?|prawns?|clams?|mussels?|crab|lobster|scallops?|squid|calamari|octopus|oysters?|cerdo|jam[oó]n|tocino|camar[oó]n(es)?)\M|חזיר|בייקון|ג[''׳]לטין|מרשמלו|שרימפס|קלמרי|свинин|бекон|креветк|желатин|خنزير|روبيان)'
    )
  );

update public.recipes
set diets = array_remove(diets, 'halal')
where 'halal' = any (diets)
  and (
    public.recipe_ingredient_key(ingredients) in (
      select public.recipe_ingredient_key(card.ingredients)
      from public.recipe_cards as card
      where card.contains is not null and not 'halal' = any (card.diets)
    )
    or pg_temp.has_ingredient(
      ingredients,
      '(\m(pork|bacon|ham|prosciutto|pancetta|chorizo|lard|gelatine?|marshmallows?|cerdo|jam[oó]n|tocino)\M|חזיר|בייקון|ג[''׳]לטין|מרשמלו|свинин|бекон|желатин|خنزير)'
    )
  );

drop function pg_temp.has_ingredient(jsonb, text);
