-- The rest of 20261214150000_repair_split_ranges.sql: ranges written with a word. 1 + "to 3 tablespoons" or 1 + "or 2
-- cans" breaks when the recipe is scaled, just like 1 + "-3 tablespoons" did. The unit keeps only its unit word, the
-- rule new imports follow (mapDualIngredients in supabase/functions/_shared/recipes/ingredientAmounts.ts).
--
-- Translations can have the range in other words than the recipe ("2 -3" became "2 до 3"), so all of them are cleaned
-- by the same rule, also where the recipe itself is fine by now. The triggers that clear a card's
-- translations and a recipe's diets and courses when its ingredients change are undone here: neither depends on the
-- amount. Recipes typed in by hand are left alone.

-- "3", "0,5", "1/2", "1 1/2" or "1½" as a number.
create or replace function pg_temp.amount_of(p_text text) returns numeric language sql immutable as $$
  select sum(case when part like '%/%'
                  then split_part(part, '/', 1)::numeric / nullif(split_part(part, '/', 2)::numeric, 0)
                  else replace(part, ',', '.')::numeric end)
  from regexp_split_to_table(btrim(regexp_replace(
         replace(replace(replace(replace(replace(replace(p_text, '½', ' 1/2'), '¼', ' 1/4'), '¾', ' 3/4'),
           '⅓', ' 1/3'), '⅔', ' 2/3'), '⅛', ' 1/8'),
         '\s*/\s*', '/', 'g')), '\s+') as part;
$$;

-- The unit without the rest of the amount's range; any other unit unchanged. A unit that only repeats the start of
-- the name ("avocados" + "avocados, cubed") goes too, or the row would read "2 avocados avocados, cubed".
create or replace function pg_temp.unit_without_range(p_quantity numeric, p_unit text, p_name text) returns text
language plpgsql immutable as $$
declare
  num constant text := '(?:\d*\s*[½¼¾⅓⅔⅛]|\d+\s+\d+\s*/\s*\d+|\d+\s*/\s*\d+|\d+(?:[.,]\d+)?)';
  range_start constant text := '^\s*(' || num || ')?\s*([-–—]|(?:to|or|a|o|à|ou|bis|oder|до|или|עד|או|إلى|أو|hasta|حتى)\s)\s*('
    || num || ')(?![\d/.,])\s*';
  found text[] := regexp_match(p_unit, range_start, 'i');
  cleaned text;
begin
  if found is null or coalesce(p_quantity, 0) <= 0
     or abs(coalesce(pg_temp.amount_of(found[1]), p_quantity) - p_quantity) > 0.01
     or pg_temp.amount_of(found[3]) <= p_quantity
     -- A word can join other things: 1 + "a 400 g can".
     or (found[2] ~ '[^-–—]' and pg_temp.amount_of(found[3]) > p_quantity * 4) then
    return p_unit;
  end if;
  cleaned := btrim(regexp_replace(p_unit, range_start, '', 'i'));
  return case when cleaned <> '' and starts_with(lower(btrim(p_name)), lower(cleaned)) then '' else cleaned end;
end;
$$;

create or replace function pg_temp.repaired(p_ingredients jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(
    case when i ? 'unit' and jsonb_typeof(i -> 'unit') = 'string'
         then jsonb_set(i, '{unit}', to_jsonb(
                pg_temp.unit_without_range((i ->> 'quantity')::numeric, i ->> 'unit', coalesce(i ->> 'name', ''))))
         else i end
    order by o), '[]'::jsonb)
  from jsonb_array_elements(p_ingredients) with ordinality as t(i, o);
$$;

create temp table range_repairs on commit drop as
select source, id, ingredients
from (
  select 'recipe' as source, r.id, r.ingredients as before, pg_temp.repaired(r.ingredients) as ingredients
  from public.recipes r
  where jsonb_typeof(r.ingredients) = 'array' and r.extraction_source is distinct from 'manual'
  union all
  select 'card', c.id, c.ingredients, pg_temp.repaired(c.ingredients)
  from public.recipe_cards c
  where jsonb_typeof(c.ingredients) = 'array'
) all_rows
where ingredients is distinct from before;

-- ── Saved recipes ──────────────────────────────────────────────────────────
create temp table recipe_labels on commit drop as
select r.id, r.diets, r.courses from public.recipes r join range_repairs f on f.source = 'recipe' and f.id = r.id;

update public.recipes r set ingredients = f.ingredients
from range_repairs f where f.source = 'recipe' and f.id = r.id;

update public.recipes r set diets = l.diets, courses = l.courses
from recipe_labels l
where l.id = r.id and (r.diets is distinct from l.diets or r.courses is distinct from l.courses);

-- ── Hub cards ──────────────────────────────────────────────────────────────
-- Copied before the update, whose trigger deletes them.
create temp table card_translations on commit drop as
select t.* from public.recipe_card_translations t
join range_repairs f on f.source = 'card' and f.id = t.card_id;

update public.recipe_cards c set ingredients = f.ingredients
from range_repairs f where f.source = 'card' and f.id = c.id;

insert into public.recipe_card_translations
  (card_id, language_code, title, ingredients, instructions, translation_version, created_at)
select card_id, language_code, title, ingredients, instructions, translation_version, created_at
from card_translations
on conflict (card_id, language_code) do update
  set title = excluded.title, ingredients = excluded.ingredients, instructions = excluded.instructions,
      translation_version = excluded.translation_version, created_at = excluded.created_at;

-- ── Every translation ──────────────────────────────────────────────────────
update public.recipe_translations t set ingredients = pg_temp.repaired(t.ingredients)
from public.recipes r
where r.id = t.recipe_id and r.extraction_source is distinct from 'manual' and jsonb_typeof(t.ingredients) = 'array'
  and pg_temp.repaired(t.ingredients) is distinct from t.ingredients;

update public.recipe_card_translations t set ingredients = pg_temp.repaired(t.ingredients)
where jsonb_typeof(t.ingredients) = 'array' and pg_temp.repaired(t.ingredients) is distinct from t.ingredients;
