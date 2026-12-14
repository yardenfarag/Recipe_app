-- An ingredient can have a `part`: the heading it is listed under ("For the sauce"). It is an optional key in the
-- ingredients JSON of recipes, Hub cards and translations, left out in a recipe with one plain list.

-- At most 60 characters (RECIPE_LIMITS.ingredientPartChars). Recipes saved before this have no part, so they still pass.
create or replace function public.recipe_ingredients_within_limits(
  p_items jsonb,
  p_require_one boolean
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  item jsonb;
  quantity numeric;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then return false; end if;
  if jsonb_array_length(p_items) > 60 then return false; end if;
  if p_require_one and jsonb_array_length(p_items) < 1 then return false; end if;

  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) <> 'object' then return false; end if;
    if jsonb_typeof(item -> 'name') is distinct from 'string' then return false; end if;
    if char_length(item ->> 'name') > 100 then return false; end if;
    if item ? 'part' and (jsonb_typeof(item -> 'part') is distinct from 'string' or char_length(item ->> 'part') > 60) then
      return false;
    end if;
    if jsonb_typeof(item -> 'quantity') is distinct from 'number' then return false; end if;
    quantity := (item ->> 'quantity')::numeric;
    if quantity < 0 or quantity > 10000 then return false; end if;
  end loop;

  return true;
end;
$$;

-- A translation also translates the headings, so two copies only share one when their headings match. Without
-- headings the key is what it was. Mirrored by contentLines in _shared/recipes/translationTargets.ts.
create or replace function public.recipe_content_key(p_title text, p_ingredients jsonb, p_instructions jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  with ingredient_lines as (
    select
      lower(btrim(item.value ->> 'name', E' \t\r\n')) || E'\x1f'
        || coalesce(item.value ->> 'quantity', '') || E'\x1f'
        || lower(btrim(coalesce(item.value ->> 'unit', ''), E' \t\r\n'))
        || case when btrim(coalesce(item.value ->> 'part', ''), E' \t\r\n') = '' then ''
                else E'\x1f' || lower(btrim(item.value ->> 'part', E' \t\r\n')) end as line,
      item.ordinality as position
    from jsonb_array_elements(case when jsonb_typeof(p_ingredients) = 'array' then p_ingredients else '[]'::jsonb end)
      with ordinality as item(value, ordinality)
    where jsonb_typeof(item.value) = 'object'
      and btrim(coalesce(item.value ->> 'name', ''), E' \t\r\n') <> ''
  ),
  step_lines as (
    select lower(btrim(item.value ->> 'text', E' \t\r\n')) as line, item.ordinality as position
    from jsonb_array_elements(case when jsonb_typeof(p_instructions) = 'array' then p_instructions else '[]'::jsonb end)
      with ordinality as item(value, ordinality)
    where jsonb_typeof(item.value) = 'object'
      and btrim(coalesce(item.value ->> 'text', ''), E' \t\r\n') <> ''
  )
  select case
    when btrim(coalesce(p_title, ''), E' \t\r\n') = '' then null
    when not exists (select 1 from ingredient_lines) and not exists (select 1 from step_lines) then null
    else md5(
      lower(btrim(p_title, E' \t\r\n')) || E'\x1e'
      || coalesce((select string_agg(line, E'\n' order by position) from ingredient_lines), '') || E'\x1e'
      || coalesce((select string_agg(line, E'\n' order by position) from step_lines), '')
    )
  end;
$$;
