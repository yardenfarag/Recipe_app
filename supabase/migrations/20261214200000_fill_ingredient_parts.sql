-- Part headings for the recipes saved before 20261214190000_ingredient_parts: every Hub card and Library recipe that
-- names an ingredient in two rows and has no headings is queued here, and the fill-ingredient-parts function works
-- the queue off, 40 rows every 10 minutes. Only `part` and the order of the rows change. Recipes typed in by hand
-- are left alone. Once the queue is empty, the job, the queue and these functions can be dropped.

-- A plain list that names the same ingredient twice. Mirrors needsParts in _shared/recipes/enrich/workOutParts.ts.
create or replace function public.ingredients_need_parts(p_ingredients jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  with items as (
    select lower(btrim(regexp_replace(i.value ->> 'name', '\s+', ' ', 'g'))) as name,
           lower(btrim(regexp_replace(regexp_replace(i.value ->> 'name', '[,،(].*$', ''), '\s+', ' ', 'g'))) as base,
           btrim(coalesce(i.value ->> 'part', '')) as part
    from jsonb_array_elements(case when jsonb_typeof(p_ingredients) = 'array' then p_ingredients else '[]'::jsonb end) i
    where jsonb_typeof(i.value) = 'object'
  )
  select not exists (select 1 from items where part <> '')
     and exists (
       select 1 from items where coalesce(name, '') <> '' group by coalesce(nullif(base, ''), name) having count(*) > 1
     );
$$;

create table if not exists public.ingredient_parts_queue (
  source text not null check (source in ('card', 'recipe')),
  row_id uuid not null,
  failed_tries int not null default 0,
  primary key (source, row_id)
);
comment on table public.ingredient_parts_queue is
  'Recipes and Hub cards from before part headings that fill-ingredient-parts still has to look at. Server only.';
alter table public.ingredient_parts_queue enable row level security;
revoke all on public.ingredient_parts_queue from anon, authenticated;
grant select, insert, update, delete on public.ingredient_parts_queue to service_role;

insert into public.ingredient_parts_queue (source, row_id)
select 'card', c.id from public.recipe_cards c
where c.extraction_status = 'full' and public.ingredients_need_parts(c.ingredients)
union all
select 'recipe', r.id from public.recipes r
where r.extraction_status = 'full' and r.extraction_source is distinct from 'manual'
  and public.ingredients_need_parts(r.ingredients)
on conflict do nothing;

-- The next rows to do, Hub cards first. A recipe the editor is recalculating waits. Rows deleted since are skipped.
create or replace function public.ingredient_parts_queue_rows(p_limit int)
returns table (source text, id uuid, title text, ingredients jsonb, instructions jsonb)
language sql
stable
set search_path = ''
as $$
  select q.source, q.row_id, coalesce(c.title, r.title), coalesce(c.ingredients, r.ingredients),
         coalesce(c.instructions, r.instructions)
  from public.ingredient_parts_queue q
  left join public.recipe_cards c on q.source = 'card' and c.id = q.row_id
  left join public.recipes r on q.source = 'recipe' and r.id = q.row_id and r.recalc_pending = '{}'
  where c.id is not null or r.id is not null
  order by q.failed_tries, q.source, q.row_id
  limit least(greatest(p_limit, 1), 100);
$$;

-- The model call for this row failed: it goes to the back of the queue, and off it after its third failure.
create or replace function public.ingredient_parts_failed(p_source text, p_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.ingredient_parts_queue set failed_tries = failed_tries + 1 where source = p_source and row_id = p_id;
  delete from public.ingredient_parts_queue where source = p_source and row_id = p_id and failed_tries >= 3;
$$;

-- The rows in their new order (p_order holds their old places, from 0), each with its heading.
create or replace function public.ingredients_with_parts(p_ingredients jsonb, p_order int[], p_parts text[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_agg(
    case when coalesce(p_parts[o.position], '') = '' then p_ingredients -> o.place
         else (p_ingredients -> o.place) || jsonb_build_object('part', p_parts[o.position]) end
    order by o.position)
  from unnest(p_order) with ordinality as o(place, position);
$$;

-- Writes the headings on one recipe or card and on its translations, and takes it off the queue. False, and nothing
-- written, when its ingredients changed since p_before was read. p_translations holds the headings per row by
-- language: {"he": ["לרוטב", …]}; a translation without any shows the recipe's own.
--
-- The triggers that clear a recipe's diets and courses and a card's translations when the ingredients change are
-- undone here: no ingredient, amount or step is different.
create or replace function public.apply_ingredient_parts(
  p_source text, p_id uuid, p_before jsonb, p_order int[], p_parts text[], p_translations jsonb
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_current jsonb;
  v_diets text[];
  v_courses text[];
  v_kept public.recipe_card_translations[];
  v_count int := cardinality(p_order);
begin
  if p_source = 'card' then
    select c.ingredients into v_current from public.recipe_cards c where c.id = p_id for update;
  else
    select r.ingredients, r.diets, r.courses into v_current, v_diets, v_courses
    from public.recipes r where r.id = p_id for update;
  end if;
  if v_current is null or v_current is distinct from p_before then return false; end if;

  -- Every row exactly once, each with a heading.
  if v_count <> jsonb_array_length(v_current) or cardinality(p_parts) <> v_count
     or exists (select 1 from generate_series(0, v_count - 1) g where g <> all (p_order))
     or exists (select 1 from unnest(p_parts) p where coalesce(btrim(p), '') = '') then
    raise exception 'apply_ingredient_parts: the order or the headings do not fit the ingredients of % %', p_source, p_id;
  end if;

  if p_source = 'card' then
    select array_agg(t) into v_kept from public.recipe_card_translations t where t.card_id = p_id;
    update public.recipe_cards set ingredients = public.ingredients_with_parts(v_current, p_order, p_parts) where id = p_id;
    insert into public.recipe_card_translations
      (card_id, language_code, title, ingredients, instructions, translation_version, created_at)
    select t.card_id, t.language_code, t.title,
      case when jsonb_array_length(t.ingredients) = v_count
           then public.ingredients_with_parts(t.ingredients, p_order,
                  array(select jsonb_array_elements_text(p_translations -> t.language_code)))
           else t.ingredients end,
      t.instructions, t.translation_version, t.created_at
    from unnest(v_kept) t
    on conflict (card_id, language_code) do update set ingredients = excluded.ingredients;
  else
    update public.recipes set ingredients = public.ingredients_with_parts(v_current, p_order, p_parts) where id = p_id;
    update public.recipes set diets = v_diets, courses = v_courses
    where id = p_id and (diets is distinct from v_diets or courses is distinct from v_courses);
    update public.recipe_translations t
    set ingredients = public.ingredients_with_parts(t.ingredients, p_order,
          array(select jsonb_array_elements_text(p_translations -> t.language_code)))
    where t.recipe_id = p_id and jsonb_array_length(t.ingredients) = v_count;
  end if;

  delete from public.ingredient_parts_queue q where q.source = p_source and q.row_id = p_id;
  return true;
end;
$$;

revoke all on function public.ingredients_need_parts(jsonb) from public, anon, authenticated;
revoke all on function public.ingredient_parts_queue_rows(int) from public, anon, authenticated;
revoke all on function public.ingredient_parts_failed(text, uuid) from public, anon, authenticated;
revoke all on function public.ingredients_with_parts(jsonb, int[], text[]) from public, anon, authenticated;
revoke all on function public.apply_ingredient_parts(text, uuid, jsonb, int[], text[], jsonb) from public, anon, authenticated;
grant execute on function public.ingredients_need_parts(jsonb) to service_role;
grant execute on function public.ingredient_parts_queue_rows(int) to service_role;
grant execute on function public.ingredient_parts_failed(text, uuid) to service_role;
grant execute on function public.ingredients_with_parts(jsonb, int[], text[]) to service_role;
grant execute on function public.apply_ingredient_parts(text, uuid, jsonb, int[], text[], jsonb) to service_role;

do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'pinch-fill-ingredient-parts') then
    perform cron.unschedule('pinch-fill-ingredient-parts');
  end if;
  perform cron.schedule(
    'pinch-fill-ingredient-parts',
    '*/10 * * * *',
    $job$
      select public.call_edge_function('fill-ingredient-parts', 'x-email-cron-secret', 'email_cron_secret')
      where exists (select 1 from public.ingredient_parts_queue_rows(1));
    $job$
  );
end;
$schedule$;
