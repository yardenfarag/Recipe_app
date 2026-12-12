-- PIN-193: a record of every time a recipe was cooked, and how many times that is.
--
-- Until now a recipe only kept the last time (recipes.last_cooked_at). The apps still write that column and nothing
-- else: a trigger turns it into a row in recipe_cooks and keeps recipes.cook_count. So store builds already on
-- phones, and guests who sign up, are counted too.
--
-- Expand only: a new table and a new column with a default. Old builds ignore both.

create table if not exists public.recipe_cooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Kept when the recipe is deleted: the cook still happened (the month summary, PIN-194, counts it).
  recipe_id uuid references public.recipes(id) on delete set null,
  cooked_at timestamptz not null,
  created_at timestamptz not null default now()
);

comment on table public.recipe_cooks is
  'PIN-193: one row per time a cook marked a recipe cooked. Written only by the trigger on recipes.last_cooked_at; read by its owner.';

create index if not exists recipe_cooks_user_cooked_at_idx on public.recipe_cooks (user_id, cooked_at desc);
create index if not exists recipe_cooks_recipe_id_idx on public.recipe_cooks (recipe_id);

alter table public.recipe_cooks enable row level security;
revoke all on public.recipe_cooks from anon, authenticated;
grant select on public.recipe_cooks to authenticated;
grant all on public.recipe_cooks to service_role;

drop policy if exists "Owners read their cooks" on public.recipe_cooks;
create policy "Owners read their cooks"
  on public.recipe_cooks for select
  to authenticated
  using (user_id = (select auth.uid()));

alter table public.recipes
  add column if not exists cook_count integer not null default 0;

comment on column public.recipes.cook_count is
  'PIN-193: how many times the recipe was marked cooked. Kept by the trigger on last_cooked_at; what a client writes on update is ignored.';

-- What we know about the past: one cook for each recipe that has a last time. Before the triggers exist, so it
-- isn't counted twice.
insert into public.recipe_cooks (user_id, recipe_id, cooked_at)
select r.user_id, r.id, r.last_cooked_at
from public.recipes r
where r.last_cooked_at is not null
  and not exists (select 1 from public.recipe_cooks c where c.recipe_id = r.id);

update public.recipes set cook_count = 1 where last_cooked_at is not null and cook_count = 0;

-- Whether moving last_cooked_at is a new cook. Within an hour it is the same one: a second tap, or the button on the
-- recipe after the one at the end of cook mode. The apps apply the same rule (shared/lib/cooks.ts).
create or replace function public.is_new_cook(p_before timestamptz, p_after timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_after is not null and (p_before is null or p_after >= p_before + interval '1 hour');
$$;

revoke all on function public.is_new_cook(timestamptz, timestamptz) from public, anon;
-- recipes_count_cooks runs as the cook, so they need it (it only compares its arguments).
grant execute on function public.is_new_cook(timestamptz, timestamptz) to authenticated, service_role;

create or replace function public.recipes_count_cooks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- A guest's recipe moving to their account, or a restored backup, brings its count.
    new.cook_count := case
      when new.last_cooked_at is null then 0
      else least(greatest(coalesce(new.cook_count, 0), 1), 9999)
    end;
  elsif public.is_new_cook(old.last_cooked_at, new.last_cooked_at) then
    new.cook_count := old.cook_count + 1;
  else
    new.cook_count := old.cook_count;
  end if;
  return new;
end;
$$;

revoke all on function public.recipes_count_cooks() from public, anon, authenticated;

drop trigger if exists recipes_count_cooks on public.recipes;
create trigger recipes_count_cooks
  before insert or update of last_cooked_at, cook_count on public.recipes
  for each row execute function public.recipes_count_cooks();

-- Security definer: clients can't write recipe_cooks themselves.
create or replace function public.recipes_record_cook()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_new_cook(case when tg_op = 'UPDATE' then old.last_cooked_at end, new.last_cooked_at) then
    insert into public.recipe_cooks (user_id, recipe_id, cooked_at)
    values (new.user_id, new.id, new.last_cooked_at);
  end if;
  return null;
end;
$$;

revoke all on function public.recipes_record_cook() from public, anon, authenticated;

drop trigger if exists recipes_record_cook on public.recipes;
create trigger recipes_record_cook
  after insert or update of last_cooked_at on public.recipes
  for each row execute function public.recipes_record_cook();
