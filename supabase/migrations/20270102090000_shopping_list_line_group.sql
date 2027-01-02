-- PIN-257 (ADR 057): which rows of the shopping list share a line, when the cook decided it.
--
-- The apps put rows for the same food on one line when they show the list; the rows stay as they were added. This
-- column holds only the cook's own choices: 'separate' keeps a row on a line of its own ("Keep separate"), and rows
-- with the same other value share a line ("Combine"). Null, for every row there is now: the app decides.
--
-- It belongs to the household, like the rest of the row, so everyone sees the same lines. Row security is the
-- table's. Apps from before this neither read nor write it, and an update that leaves it out keeps it.

alter table public.shopping_list_items
  add column line_group text,
  add constraint shopping_list_items_line_group_length check (char_length(line_group) between 1 and 64);

comment on column public.shopping_list_items.line_group is
  'The cook''s choice of line (ADR 057): null = the app decides, ''separate'' = a line of its own, otherwise rows with the same value share one.';
comment on table public.shopping_list_items is
  'The household''s grocery list (ADR 034); user_id is who added the row. The apps combine rows into lines when they show them (ADR 057).';

-- A guest's choices come along when they sign in.
create or replace function public.migrate_guest_shopping_list(p_user_id uuid, p_items jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  if auth.uid() is null or auth.uid() is distinct from p_user_id then
    raise exception 'Authenticated user does not match migration owner.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Shopping list payload must be an array.';
  end if;

  insert into public.shopping_list_items (
    user_id,
    name,
    quantity,
    unit,
    checked,
    source_recipe_ids,
    line_group,
    created_at,
    updated_at
  )
  select
    p_user_id,
    item.name,
    item.quantity,
    item.unit,
    coalesce(item.checked, false),
    item.source_recipe_ids,
    nullif(left(item.line_group, 64), ''),
    coalesce(item.created_at, now()),
    coalesce(item.updated_at, now())
  from jsonb_to_recordset(p_items) as item(
    name text,
    quantity numeric,
    unit text,
    checked boolean,
    source_recipe_ids text[],
    line_group text,
    created_at timestamptz,
    updated_at timestamptz
  )
  where char_length(trim(item.name)) > 0;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

revoke all on function public.migrate_guest_shopping_list(uuid, jsonb) from public;
grant execute on function public.migrate_guest_shopping_list(uuid, jsonb) to authenticated;

-- Someone who leaves a household takes a copy of the list, with its lines as they were. Only the list's columns differ
-- from 20261126130000_households.sql.
create or replace function public.household_split_off(p_household uuid, p_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new uuid;
begin
  insert into public.households (staples)
  select h.staples from public.households h where h.id = p_household
  returning id into v_new;

  update public.household_members
  set household_id = v_new, display_name = '', joined_at = now()
  where user_id = p_user and household_id = p_household;

  insert into public.shopping_list_items
    (household_id, user_id, name, quantity, unit, checked, source_recipe_ids, line_group, created_at, updated_at)
  select v_new, p_user, s.name, s.quantity, s.unit, s.checked, s.source_recipe_ids, s.line_group, s.created_at, s.updated_at
  from public.shopping_list_items s
  where s.household_id = p_household;

  insert into public.pantry_items
    (household_id, user_id, name, name_en, brand, place, aisle, source, added_at, last_seen_at)
  select v_new, p_user, p.name, p.name_en, p.brand, p.place, p.aisle, p.source, p.added_at, p.last_seen_at
  from public.pantry_items p
  where p.household_id = p_household
  order by p.last_seen_at desc
  limit 600;

  return v_new;
end;
$$;

revoke all on function public.household_split_off(uuid, uuid) from public, anon, authenticated;
