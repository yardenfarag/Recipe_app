-- Repairs recipes whose amount was a range in the source ("2-3 onions"). The import saved it in one of two wrong ways:
--   * a row for each end, 2 onions and 3 onions, which the shopping list adds up to 5;
--   * the rest of the range in the unit, 2 + "-3 cloves", which breaks when the recipe is scaled.
-- Both become one row with the lower amount, the rule new imports follow (mapDualIngredients in
-- supabase/functions/_shared/recipes/ingredientAmounts.ts). Recipes typed in by hand are left alone.
--
-- Translations are matched to a recipe's ingredients by position, so they lose the same rows. The triggers that
-- clear a card's translations and a recipe's diets and courses when its ingredients change are undone here: neither
-- depends on the amount.

-- "3", "0,5", "1/2" or "1 1/2" as a number.
create function pg_temp.amount_of(p_text text) returns numeric language sql immutable as $$
  select sum(case when part like '%/%'
                  then split_part(part, '/', 1)::numeric / nullif(split_part(part, '/', 2)::numeric, 0)
                  else replace(part, ',', '.')::numeric end)
  from regexp_split_to_table(regexp_replace(btrim(p_text), '\s*/\s*', '/', 'g'), '\s+') as part;
$$;

-- The unit without the rest of the amount's range; any other unit unchanged. A unit that only repeats the start of
-- the name ("avocados" + "avocados, cubed") goes too, or the row would read "2 avocados avocados, cubed".
create function pg_temp.unit_without_range(p_quantity numeric, p_unit text, p_name text) returns text
language plpgsql immutable as $$
declare
  num constant text := '(?:\d+\s+\d+\s*/\s*\d+|\d+\s*/\s*\d+|\d+(?:[.,]\d+)?)';
  range_start constant text := '^\s*(' || num || ')?\s*[-–—]\s*(' || num || ')(?![\d/.,])\s*';
  found text[] := regexp_match(p_unit, range_start);
  cleaned text;
begin
  if found is null or coalesce(p_quantity, 0) <= 0
     or abs(coalesce(pg_temp.amount_of(found[1]), p_quantity) - p_quantity) > 0.01
     or pg_temp.amount_of(found[2]) <= p_quantity then
    return p_unit;
  end if;
  cleaned := btrim(regexp_replace(p_unit, range_start, ''));
  return case when cleaned <> '' and starts_with(lower(btrim(p_name)), lower(cleaned)) then '' else cleaned end;
end;
$$;

-- The positions (from 1) of the rows that stay: all but the second half of a split range.
create function pg_temp.kept_rows(p_ingredients jsonb) returns bigint[] language sql immutable as $$
  with rows as (
    select o,
           lower(btrim(i ->> 'name')) as name,
           rtrim(lower(btrim(coalesce(i ->> 'unit', ''))), 's') as unit,
           coalesce((i ->> 'quantity')::numeric, 0) as quantity
    from jsonb_array_elements(p_ingredients) with ordinality as t(i, o)
  ), pairs as (
    select rows.*, lag(name) over w as name_before, lag(unit) over w as unit_before, lag(quantity) over w as before
    from rows window w as (order by o)
  )
  select array_agg(o order by o) from pairs
  where not coalesce(name = name_before and unit = unit_before and before > 0
                     and quantity > before and quantity <= before * 2, false);
$$;

create function pg_temp.repaired(p_ingredients jsonb, p_kept bigint[]) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(
    case when i ? 'unit' and jsonb_typeof(i -> 'unit') = 'string'
         then jsonb_set(i, '{unit}', to_jsonb(
                pg_temp.unit_without_range((i ->> 'quantity')::numeric, i ->> 'unit', coalesce(i ->> 'name', ''))))
         else i end
    order by o), '[]'::jsonb)
  from jsonb_array_elements(p_ingredients) with ordinality as t(i, o)
  where o = any (p_kept);
$$;

create temp table range_repairs on commit drop as
select source, id, count_before, kept, ingredients
from (
  select 'recipe' as source, r.id, jsonb_array_length(r.ingredients) as count_before, k.kept, r.ingredients as before,
         pg_temp.repaired(r.ingredients, k.kept) as ingredients
  from public.recipes r cross join lateral (select pg_temp.kept_rows(r.ingredients) as kept) k
  where jsonb_typeof(r.ingredients) = 'array' and r.extraction_source is distinct from 'manual'
  union all
  select 'card', c.id, jsonb_array_length(c.ingredients), k.kept, c.ingredients, pg_temp.repaired(c.ingredients, k.kept)
  from public.recipe_cards c cross join lateral (select pg_temp.kept_rows(c.ingredients) as kept) k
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

update public.recipe_translations t set ingredients = pg_temp.repaired(t.ingredients, f.kept)
from range_repairs f
where f.source = 'recipe' and f.id = t.recipe_id and jsonb_typeof(t.ingredients) = 'array'
  and jsonb_array_length(t.ingredients) = f.count_before;

-- ── Hub cards ──────────────────────────────────────────────────────────────
-- Copied before the update, whose trigger deletes them.
create temp table card_translations on commit drop as
select t.*, f.kept from public.recipe_card_translations t
join range_repairs f on f.source = 'card' and f.id = t.card_id
where jsonb_typeof(t.ingredients) = 'array' and jsonb_array_length(t.ingredients) = f.count_before;

update public.recipe_cards c set ingredients = f.ingredients
from range_repairs f where f.source = 'card' and f.id = c.id;

insert into public.recipe_card_translations
  (card_id, language_code, title, ingredients, instructions, translation_version, created_at)
select card_id, language_code, title, pg_temp.repaired(ingredients, kept), instructions, translation_version, created_at
from card_translations
on conflict (card_id, language_code) do update
  set title = excluded.title, ingredients = excluded.ingredients, instructions = excluded.instructions,
      translation_version = excluded.translation_version, created_at = excluded.created_at;
