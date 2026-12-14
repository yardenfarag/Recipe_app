-- PIN-229: repairs amounts whose fraction was split between the quantity and the unit. "3/4 cup sugar" was saved as
-- 3 + "3/4 cup", 3 + "/4 cup" or 3 + "4 cup", and the public page read "3 3/4 cup sugar". The converted amounts saved
-- next to it (spoons: 0.75 cup) are right, so the reading that agrees with them is the amount: the rule new imports
-- follow (withoutAmountInUnit in supabase/functions/_shared/recipes/ingredientAmounts.ts). Also takes out of the unit
-- the ranges written with ½, which 20261214150000_repair_split_ranges.sql didn't read ("0.25" + "-½ teaspoon").
-- Recipes typed in by hand, and units with a pack size ("15-oz can"), are left alone.
--
-- Covers saved recipes (and the original kept beside an adapted one), Hub cards, and their translations. No row is
-- added or removed and no name changes, so a recipe keeps its diets and courses. A card's translations are put back,
-- because a trigger clears them when an amount changes.

-- The helpers have names of their own: a replay runs every migration in one session, where temporary functions stay.

-- "3", "0,5", "1/2", "1 1/2", "¾" or "1½" as a number.
create function pg_temp.fraction_amount(p_text text) returns numeric language sql immutable as $$
  select sum(case when part like '%/%'
                  then split_part(part, '/', 1)::numeric / nullif(split_part(part, '/', 2)::numeric, 0)
                  else replace(part, ',', '.')::numeric end)
  from regexp_split_to_table(btrim(regexp_replace(
    replace(replace(replace(replace(replace(replace(replace(replace(replace(p_text,
      '½', ' 1/2'), '¼', ' 1/4'), '¾', ' 3/4'), '⅓', ' 1/3'), '⅔', ' 2/3'), '⅛', ' 1/8'), '⅜', ' 3/8'), '⅝', ' 5/8'),
      '⅞', ' 7/8'),
    '\s*/\s*', '/', 'g')), '\s+') as part;
$$;

-- Teaspoons in one of this unit, in the app's languages. Null for any other unit.
create function pg_temp.fraction_teaspoons(p_unit text) returns numeric language sql immutable as $$
  select case
    when u ~ '^(tsp|tsps|teaspoons?|cdtas?|cucharaditas?|ч\. ?л\.?|чайн\S+ лож\S+|כפית|כפיות|ملعقة صغيرة|ملاعق صغيرة)$' then 1
    when u ~ '^(tbsp|tbsps|tablespoons?|cdas?|cucharadas?|ст\. ?л\.?|столов\S+ лож\S+|כף|כפות|ملعقة كبيرة|ملاعق كبيرة)$' then 3
    when u ~ '^(c\.?|cups?|tazas?|стакан\S*|כוס|כוסות|كوب|أكواب)$' then 48
  end
  from (select regexp_replace(lower(btrim(regexp_replace(p_unit, '\(.*$', ''))), ' de$', '') as u) t;
$$;

create function pg_temp.fraction_row(p_row jsonb) returns jsonb language plpgsql immutable as $$
declare
  num constant text := '(\d+\s*[½¼¾⅓⅔⅛⅜⅝⅞]|[½¼¾⅓⅔⅛⅜⅝⅞]|\d+\s+\d+\s*/\s*\d+|\d+\s*/\s*\d+|\d+(?:[.,]\d+)?)';
  unit text := btrim(coalesce(p_row ->> 'unit', ''));
  spoons_unit text := btrim(coalesce(p_row #>> '{spoons,unit}', ''));
  quantity numeric;
  -- The converted amount: as saved, and in teaspoons.
  spoons_quantity numeric := case when jsonb_typeof(p_row #> '{spoons,quantity}') = 'number'
                                  then (p_row #>> '{spoons,quantity}')::numeric end;
  spoons numeric;
  in_unit numeric;
  rest text;
  size numeric;
  best numeric;
  found text[];
begin
  if jsonb_typeof(p_row) <> 'object' or jsonb_typeof(p_row -> 'quantity') is distinct from 'number'
     or unit !~ '^[-–—/]?\s*[\d½¼¾⅓⅔⅛⅜⅝⅞]' then
    return p_row;
  end if;
  quantity := (p_row ->> 'quantity')::numeric;
  if quantity <= 0 then
    return p_row;
  end if;

  -- "-½ teaspoon", "2-3 tbsp": the rest of a range.
  found := regexp_match(unit, '^' || num || '?\s*[-–—]\s*' || num || '(?![\d/.,])');
  if found is not null then
    if abs(coalesce(pg_temp.fraction_amount(found[1]), quantity) - quantity) <= 0.01
       and pg_temp.fraction_amount(found[2]) > quantity then
      return jsonb_set(p_row, '{unit}', to_jsonb(
        btrim(regexp_replace(unit, '^' || num || '?\s*[-–—]\s*' || num || '(?![\d/.,])\s*', ''))));
    end if;
    return p_row;
  end if;

  -- "/4 cup": the end of a fraction.
  found := regexp_match(unit, '^/\s*(\d+)(?![\d/.,])\s*(?:de\s+)?(.*)$', 'i');
  if found is not null then
    return case when found[1]::numeric = 0 then p_row
      else p_row || jsonb_build_object('quantity', trim_scale(round(quantity / found[1]::numeric, 3)), 'unit', found[2]) end;
  end if;

  found := regexp_match(unit, '^' || num || '(?![\d/.,])\s*(?:de\s+)?(.*)$', 'i');
  if found is null then
    return p_row;
  end if;
  in_unit := pg_temp.fraction_amount(found[1]);
  rest := btrim(found[2]);

  -- 1 + "1 lb": the amount twice. "1 lb" may have been copied into spoons as well.
  if in_unit = quantity and rest ~* '^(lbs?|pounds?|фунт\S*|libras?|ליברה|פאונד|باوند|رطل)\.?$' then
    p_row := jsonb_set(p_row, '{unit}', to_jsonb(rest));
    if spoons_unit ~* '^[\d.]+ (lbs?|pounds?)$' and spoons_quantity = quantity then
      p_row := jsonb_set(p_row, '{spoons,unit}', '"lb"');
    end if;
    return p_row;
  end if;

  size := pg_temp.fraction_teaspoons(rest);
  spoons := spoons_quantity * pg_temp.fraction_teaspoons(spoons_unit);
  if in_unit is null or in_unit <= 0 or size is null or spoons is null or spoons <= 0 then
    return p_row;
  end if;
  select reading into best
  from unnest(array[
    in_unit,
    case when in_unit < 1 then quantity + in_unit end,
    case when in_unit = trunc(in_unit) and quantity < in_unit then quantity / in_unit end,
    quantity
  ]) as reading
  where reading is not null
  order by abs(reading * size / spoons - 1) limit 1;
  if abs(best * size / spoons - 1) > 0.05 then
    return p_row;
  end if;
  return p_row || jsonb_build_object('quantity', trim_scale(round(best, 3)), 'unit', rest);
end;
$$;

create function pg_temp.fraction_rows(p_ingredients jsonb) returns jsonb language sql immutable as $$
  select case when jsonb_typeof(p_ingredients) = 'array' then
    (select coalesce(jsonb_agg(pg_temp.fraction_row(i) order by o), '[]'::jsonb)
     from jsonb_array_elements(p_ingredients) with ordinality as t(i, o))
  else p_ingredients end;
$$;

-- ── Saved recipes ──────────────────────────────────────────────────────────
create temp table fraction_recipes on commit drop as
select id, ingredients, original
from (
  select r.id, pg_temp.fraction_rows(r.ingredients) as ingredients, r.ingredients as before,
         pg_temp.fraction_rows(r.kitchen_original -> 'ingredients') as original,
         r.kitchen_original -> 'ingredients' as original_before
  from public.recipes r
  where r.extraction_source is distinct from 'manual'
) all_rows
where ingredients is distinct from before or original is distinct from original_before;

update public.recipes r
set ingredients = f.ingredients,
    kitchen_original = case when f.original is null then r.kitchen_original
                            else jsonb_set(r.kitchen_original, '{ingredients}', f.original) end
from fraction_recipes f where f.id = r.id;

update public.recipe_translations t set ingredients = pg_temp.fraction_rows(t.ingredients)
from fraction_recipes f
where f.id = t.recipe_id and t.ingredients is distinct from pg_temp.fraction_rows(t.ingredients);

-- ── Hub cards ──────────────────────────────────────────────────────────────
create temp table fraction_cards on commit drop as
select id, ingredients
from (select c.id, c.ingredients as before, pg_temp.fraction_rows(c.ingredients) as ingredients from public.recipe_cards c) all_rows
where ingredients is distinct from before;

-- Copied before the update, whose trigger deletes them.
create temp table fraction_card_translations on commit drop as
select t.* from public.recipe_card_translations t join fraction_cards f on f.id = t.card_id;

update public.recipe_cards c set ingredients = f.ingredients from fraction_cards f where f.id = c.id;

insert into public.recipe_card_translations
  (card_id, language_code, title, ingredients, instructions, translation_version, created_at)
select card_id, language_code, title, pg_temp.fraction_rows(ingredients), instructions, translation_version, created_at
from fraction_card_translations
on conflict (card_id, language_code) do update
  set title = excluded.title, ingredients = excluded.ingredients, instructions = excluded.instructions,
      translation_version = excluded.translation_version, created_at = excluded.created_at;

-- The two new vegan desserts hidden for their amounts (PIN-225) are right now: show them.
update public.recipe_cards set hidden_at = null, hidden_reason = null
where id in ('1cd0a652-d8ce-4252-9cac-1096d417e8f3', 'e3d96734-27ae-42cc-886b-78e64007527b')
  and hidden_reason = 'wrong ingredient amounts (PIN-225)';
