-- Ask Pinch gives a recipe it already wrote to the next cook who asks for the same plain dish ("shakshuka for 2").
--
-- * ask_recipes: recipes Pinch wrote for a plain ask. They are written from the dish, the servings and the time alone,
--   never from the cook's own words, and only for cooks with no allergies, diets or dislikes (askReuse.ts decides). No
--   cook's id is on the recipe.
-- * ask_recipe_cooks: who already got which one, so nobody pays twice for the same recipe. A deleted account's rows go
--   with it.
-- * A recipe is given for 90 days, then deleted. Cooks keep their own saved copies. Its picture lies in
--   recipe-thumbnails/ai/, which no clean-up job touches.
--
-- Expand only: new tables and functions. Without them an ask is written as before.

create table if not exists public.ask_recipes (
  id uuid primary key default gen_random_uuid(),
  reuse_key text not null check (char_length(reuse_key) between 1 and 400),
  language text not null check (language in ('en', 'he', 'ar', 'ru', 'es')),
  dish text not null,
  recipe jsonb not null check (jsonb_typeof(recipe) = 'object'),
  times_given integer not null default 0 check (times_given >= 0),
  created_at timestamptz not null default now()
);

comment on table public.ask_recipes is
  'Recipes Ask Pinch wrote for a plain ask, given again to other cooks who ask for the same dish. Server only.';
comment on column public.ask_recipes.reuse_key is
  'Version, language, dish, dish or drink, servings and time, from askReuse.ts. Nothing the cook typed.';
comment on column public.ask_recipes.times_given is 'Cooks who got it, the first one included.';

create index if not exists ask_recipes_reuse_key_idx on public.ask_recipes (reuse_key, created_at desc);

create table if not exists public.ask_recipe_cooks (
  ask_recipe_id uuid not null references public.ask_recipes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  given_at timestamptz not null default now(),
  primary key (ask_recipe_id, user_id)
);

comment on table public.ask_recipe_cooks is 'Which cook already got which ask_recipes row. Server only.';

create index if not exists ask_recipe_cooks_user_idx on public.ask_recipe_cooks (user_id);

-- No policies: only the functions below (service role) and the dashboard touch them.
alter table public.ask_recipes enable row level security;
alter table public.ask_recipe_cooks enable row level security;
revoke all on public.ask_recipes from anon, authenticated;
revoke all on public.ask_recipe_cooks from anon, authenticated;

-- A recipe for this key that the cook hasn't had, the newest first. p_again: the same request came twice because its
-- answer got lost, so the one it already got that day comes first.
create or replace function public.find_ask_recipe(p_user_id uuid, p_key text, p_again boolean default false)
returns table (id uuid, recipe jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.recipe
  from public.ask_recipes a
  left join public.ask_recipe_cooks c on c.ask_recipe_id = a.id and c.user_id = p_user_id
  where a.reuse_key = p_key
    and a.created_at > now() - interval '90 days'
    and (c.user_id is null or (coalesce(p_again, false) and c.given_at > now() - interval '1 day'))
  order by c.given_at desc nulls last, a.created_at desc
  limit 1;
$$;

-- The cook got this recipe. Counts each cook once.
create or replace function public.give_ask_recipe(p_user_id uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.ask_recipe_cooks (ask_recipe_id, user_id) values (p_id, p_user_id)
  on conflict (ask_recipe_id, user_id) do nothing;
  if found then
    update public.ask_recipes set times_given = times_given + 1 where id = p_id;
  end if;
end;
$$;

-- Keeps a recipe just written for this cook, and drops the ones too old to give.
create or replace function public.keep_ask_recipe(p_user_id uuid, p_key text, p_language text, p_dish text, p_recipe jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  delete from public.ask_recipes where created_at < now() - interval '90 days';
  insert into public.ask_recipes (reuse_key, language, dish, recipe)
  values (p_key, p_language, p_dish, p_recipe)
  returning id into v_id;
  perform public.give_ask_recipe(p_user_id, v_id);
  return v_id;
end;
$$;

revoke all on function public.find_ask_recipe(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.give_ask_recipe(uuid, uuid) from public, anon, authenticated;
revoke all on function public.keep_ask_recipe(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.find_ask_recipe(uuid, text, boolean) to service_role;
grant execute on function public.give_ask_recipe(uuid, uuid) to service_role;
grant execute on function public.keep_ask_recipe(uuid, text, text, text, jsonb) to service_role;
