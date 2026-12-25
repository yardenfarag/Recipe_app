-- PIN-220: share a collection with a link (docs/adr/048-share-a-collection.md).
--
-- 1. collection_shares: one link per collection. Deleting the collection or the account deletes it, and the link stops.
-- 2. collection_share_recipes: the copies behind the link, made when the owner shares. Deleting a recipe takes its copy
--    out of the link, as it turns off a link to that recipe alone.
-- 3. collection_share_saves: who saved from it and the collection that made.
-- 4. shared_collection_copies: which of the link's recipes a person already has.
-- 5. Product events and admin_collection_share_steps: links shared, opened and saved.
--
-- Expand only. The tables have no client policies: the collection-share Edge Function is the only way in.

create table if not exists public.collection_shares (
  token text primary key check (char_length(token) between 16 and 64),
  collection_id uuid not null unique references public.collections(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists collection_shares_created_by_idx on public.collection_shares (created_by);

create table if not exists public.collection_share_recipes (
  -- What the link calls the recipe. It stays the same when the owner shares again.
  id uuid not null default gen_random_uuid() unique,
  token text not null references public.collection_shares(token) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  position integer not null check (position >= 0),
  snapshot jsonb not null,
  primary key (token, recipe_id)
);
create index if not exists collection_share_recipes_recipe_id_idx on public.collection_share_recipes (recipe_id);

create table if not exists public.collection_share_saves (
  token text not null references public.collection_shares(token) on delete cascade,
  saved_by uuid not null references public.profiles(id) on delete cascade,
  -- Set once they saved all. Saving all again adds to it.
  collection_id uuid references public.collections(id) on delete set null,
  -- Recipes that were new to them.
  recipes_added integer not null default 0 check (recipes_added >= 0),
  created_at timestamptz not null default now(),
  primary key (token, saved_by)
);
create index if not exists collection_share_saves_saved_by_idx on public.collection_share_saves (saved_by);
create index if not exists collection_share_saves_collection_id_idx on public.collection_share_saves (collection_id);

comment on table public.collection_shares is
  'PIN-220: the link to a collection. Only the collection-share Edge Function reads or writes it.';
comment on table public.collection_share_recipes is
  'PIN-220: copies of the recipes behind a collection link, as they were when it was last shared.';
comment on table public.collection_share_saves is 'PIN-220: who saved recipes from a collection link.';

alter table public.collection_shares enable row level security;
alter table public.collection_share_recipes enable row level security;
alter table public.collection_share_saves enable row level security;
revoke all on public.collection_shares, public.collection_share_recipes, public.collection_share_saves from anon, authenticated;
grant all on public.collection_shares, public.collection_share_recipes, public.collection_share_saves to service_role;

-- For each recipe behind the link: the id this person's copy gets (always the same one, so saving twice can't make two),
-- and the recipe they already have, if any. That is the owner's own recipe, a copy saved from this link before, or one
-- from the same page, by the rule of recipes_user_original_url_origin_unique.
create or replace function public.shared_collection_copies(p_token text, p_user_id uuid)
returns table (id uuid, copy_id uuid, owned_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, c.copy_id, (
    select r.id
    from recipes r
    where r.user_id = p_user_id
      and (
        r.id = s.recipe_id
        or r.id = c.copy_id
        or (
          r.original_url = nullif(btrim(s.snapshot ->> 'original_url'), '')
          and (r.extraction_source is not distinct from 'invented')
              = ((s.snapshot ->> 'extraction_source') is not distinct from 'invented')
        )
      )
    order by (r.id = s.recipe_id) desc, (r.id = c.copy_id) desc
    limit 1
  )
  from collection_share_recipes s
  cross join lateral (select md5(s.id::text || p_user_id::text)::uuid as copy_id) c
  where s.token = p_token
  order by s.position;
$$;

revoke all on function public.shared_collection_copies(text, uuid) from public, anon, authenticated;
grant execute on function public.shared_collection_copies(text, uuid) to service_role;

-- Never a token, a title or a name.
--   collection_shared          the link left Pinch, as far as the app can tell. outcome: shared, copied.
--   collection_link_opened     a shared collection was opened. at: page (the web page), app, web.
--   collection_save_tapped     they tapped Save. at: as above. what: all, one.
alter table public.product_events
  drop constraint if exists product_events_name_check;

alter table public.product_events
  add constraint product_events_name_check
  check (
    name in (
      'recipe_extracted',
      'recipe_saved',
      'paywall_viewed',
      'onboarding_completed',
      'web_intro_viewed',
      'web_intro_clicked',
      'app_shared',
      'heard_about',
      'recipe_cooked',
      'first_recipes_picked',
      'event_created',
      'event_menu_made',
      'event_list_made',
      'event_shared',
      'recipe_share_started',
      'recipe_shared',
      'share_link_opened',
      'share_save_tapped',
      'import_out_of_credits',
      'collection_shared',
      'collection_link_opened',
      'collection_save_tapped'
    )
  ) not valid;

alter table public.product_events validate constraint product_events_name_check;

-- Days start at midnight in p_tz, and admins are left out, as in admin_share_steps.
create or replace function public.admin_collection_share_steps(
  p_days integer default 30,
  p_tz text default 'UTC',
  p_include_admins boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_tz text := coalesce(nullif(trim(p_tz), ''), 'UTC');
  v_since timestamptz;
  v_excluded uuid[];
  v_result jsonb;
begin
  if (select auth.uid()) is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  begin
    perform now() at time zone v_tz;
  exception when invalid_parameter_value then
    v_tz := 'UTC';
  end;
  v_since := ((now() at time zone v_tz)::date - (v_days - 1))::timestamp at time zone v_tz;
  v_excluded := case
    when coalesce(p_include_admins, false) then '{}'::uuid[]
    else array(select id from profiles where is_admin = true)
  end;

  with
  ev as (
    select e.name, coalesce(e.guest_install_id, e.user_id::text) as person
    from product_events e
    where e.created_at >= v_since
      and e.name in ('collection_shared', 'collection_link_opened', 'collection_save_tapped')
      and not coalesce(e.user_id = any(v_excluded), false)
      and not exists (
        select 1 from product_events a
        where a.user_id = any(v_excluded) and a.guest_install_id = e.guest_install_id
      )
  ),
  saves as (
    select s.saved_by, s.recipes_added
    from collection_share_saves s
    where s.created_at >= v_since and not (s.saved_by = any(v_excluded))
  )
  select jsonb_build_object(
    'shared', (select count(*) from ev where name = 'collection_shared'),
    'opened', (select count(*) from ev where name = 'collection_link_opened'),
    'opened_people', (select count(distinct person) from ev where name = 'collection_link_opened'),
    'save_tapped_people', (select count(distinct person) from ev where name = 'collection_save_tapped'),
    'saved_people', (select count(distinct saved_by) from saves),
    'recipes_added', (select coalesce(sum(recipes_added), 0) from saves)
  ) into v_result;

  return v_result;
end;
$$;

comment on function public.admin_collection_share_steps(integer, text, boolean) is
  'PIN-220: how far shared collection links get, for the admin dashboard.';

revoke all on function public.admin_collection_share_steps(integer, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_collection_share_steps(integer, text, boolean) to authenticated;
