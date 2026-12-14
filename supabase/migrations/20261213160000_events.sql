-- PIN-223: cooking for guests. A person plans an event (who eats what, how many dishes), gets a menu for it, and can
-- share the menu with a link.
--   * events: the event itself. `needs` is the allergies and diets, each for everyone or for some of the guests. It
--     never leaves the owner: no share function reads it.
--   * event_dishes: the menu. A dish comes from one of the owner's recipes or from a Hub card; its title is kept, in
--     the owner's language, so the menu still reads right when the recipe is deleted. PIN-222 (who brings what) adds
--     to this table: a dish someone brings has a title and neither recipe.
--   * event_shares: one link per event. The host turns it on and says what it shows; guests only reach it through the
--     event-share function. Deleting the event deletes it, which turns the link off.
--   * event_recipe_allergens(): what the caller's own recipes contain, from the Hub card each was saved from.
--     Library recipes have no allergen check of their own; a recipe whose ingredients were changed, or with no card,
--     isn't listed, and the menu treats it as not checked.
--
-- Expand only: new tables and functions. Old builds don't read any of it.

create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  -- The host's own calendar day, not a timestamp: it doesn't move when they travel.
  event_date date not null,
  -- Everyone who eats, the host included.
  people smallint not null check (people between 1 and 48),
  -- [{ "kind": "allergy" | "diet" | "other", "key": "tree_nuts", "guests": 2 | null }], null = everyone. The apps clean it.
  needs jsonb not null default '[]'::jsonb check (jsonb_typeof(needs) = 'array' and pg_column_size(needs) <= 4096),
  -- { "starter": 2, "main": 2, "side": 1, "dessert": 1 }
  courses jsonb not null default '{}'::jsonb check (jsonb_typeof(courses) = 'object' and pg_column_size(courses) <= 512),
  -- Kitchen appliances they can't use there (ADR 017 keys): the menu leaves out recipes that need one.
  missing_appliances text[] not null default '{}' check (cardinality(missing_appliances) <= 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.events is
  'PIN-223: an event someone cooks for. needs (allergies and diets) is never part of a shared menu.';

create index events_user_date_idx on public.events (user_id, event_date);

create table public.event_dishes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  course text not null check (course in ('starter', 'main', 'side', 'dessert')),
  position smallint not null default 0,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  recipe_id uuid references public.recipes(id) on delete set null,
  card_id uuid references public.recipe_cards(id) on delete set null,
  -- The host chose it themselves, so it may not fit the guests. The menu says so and never swaps it on its own.
  added_by_host boolean not null default false,
  -- When its ingredients went on the shopping list, so they aren't added twice, and for how many times the recipe:
  -- with more guests later, the list offers only the difference.
  listed_at timestamptz,
  listed_times numeric(5, 1) check (listed_times > 0),
  created_at timestamptz not null default now(),
  check (recipe_id is null or card_id is null)
);

comment on table public.event_dishes is
  'PIN-223: the menu of an event. One dish from the host''s recipes (recipe_id) or the Hub (card_id); neither once that recipe is gone.';

create index event_dishes_event_idx on public.event_dishes (event_id);
create index event_dishes_recipe_idx on public.event_dishes (recipe_id) where recipe_id is not null;
create index event_dishes_card_idx on public.event_dishes (card_id) where card_id is not null;

create table public.event_shares (
  -- 144 random bits, safe in an address. The apps never choose it.
  token text primary key default translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_'),
  event_id uuid not null unique references public.events(id) on delete cascade,
  -- Guests can read the recipes too, not only the dishes.
  include_recipes boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.event_shares is
  'PIN-223: the link to an event''s menu. The host makes and changes it; guests read the menu through the event-share function. Goes with the event.';

-- ── Row level security ─────────────────────────────────────────────────────
alter table public.events enable row level security;
alter table public.event_dishes enable row level security;
alter table public.event_shares enable row level security;

create policy "Users read own events" on public.events for select
  using ((select auth.uid()) = user_id);
create policy "Users add own events" on public.events for insert
  with check ((select auth.uid()) = user_id);
create policy "Users change own events" on public.events for update
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users remove own events" on public.events for delete
  using ((select auth.uid()) = user_id);

create policy "Users read own event dishes" on public.event_dishes for select
  using (exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid())));
create policy "Users add own event dishes" on public.event_dishes for insert
  with check (
    exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid()))
    and (recipe_id is null or exists (select 1 from public.recipes r where r.id = recipe_id and r.user_id = (select auth.uid())))
  );
create policy "Users change own event dishes" on public.event_dishes for update
  using (exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid())))
  with check (
    exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid()))
    and (recipe_id is null or exists (select 1 from public.recipes r where r.id = recipe_id and r.user_id = (select auth.uid())))
  );
create policy "Users remove own event dishes" on public.event_dishes for delete
  using (exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid())));

create policy "Users read own event links" on public.event_shares for select
  using (exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid())));
create policy "Users add own event links" on public.event_shares for insert
  with check (exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid())));
create policy "Users change own event links" on public.event_shares for update
  using (exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid())))
  with check (exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid())));

revoke all on public.events, public.event_dishes, public.event_shares from anon, authenticated;
grant select, insert, update, delete on public.events, public.event_dishes to authenticated;
grant select on public.event_shares to authenticated;
-- event_id too: PostgREST's upsert writes it back unchanged.
grant insert (event_id, include_recipes), update (event_id, include_recipes) on public.event_shares to authenticated;
grant all on public.events, public.event_dishes, public.event_shares to service_role;

-- ── Limits: these stop a runaway client, not a person ──────────────────────
create or replace function public.events_within_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.events where user_id = new.user_id) >= 500 then
    raise exception 'events_full' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create or replace function public.event_dishes_within_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Another menu goes in before the old one goes out, and the form asks for up to 24 dishes: room for two of those
  -- and the host's own.
  if (select count(*) from public.event_dishes where event_id = new.event_id) >= 100 then
    raise exception 'event_menu_full' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create or replace function public.events_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.events_within_limit() from public, anon, authenticated;
revoke all on function public.event_dishes_within_limit() from public, anon, authenticated;
revoke all on function public.events_touch() from public, anon, authenticated;

create trigger events_within_limit before insert on public.events
  for each row execute function public.events_within_limit();
create trigger event_dishes_within_limit before insert on public.event_dishes
  for each row execute function public.event_dishes_within_limit();
create trigger events_touch before update on public.events
  for each row execute function public.events_touch();

-- ── What the caller's own recipes contain ──────────────────────────────────
create or replace function public.event_recipe_allergens()
returns table (recipe_id uuid, contains text[])
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (r.id) r.id, c.contains
  from public.recipes r
  join public.recipe_cards c
    on c.canonical_key = public.recipe_card_canonical_key(r.platform, r.original_url)
  where r.user_id = auth.uid()
    and r.original_url is not null
    and c.contains is not null
    and public.recipe_ingredient_key(c.ingredients) = public.recipe_ingredient_key(r.ingredients)
  order by r.id;
$$;

comment on function public.event_recipe_allergens() is
  'PIN-223: allergens of the caller''s recipes that are still the same as the Hub card they came from.';

revoke all on function public.event_recipe_allergens() from public, anon;
grant execute on function public.event_recipe_allergens() to authenticated;

-- What people do with it (ADR 020). Never a name, an allergy or anything typed.
--   event_created    an event was set up (how many people, how many dishes).
--   event_menu_made  Pinch suggested its menu (how many dishes, and how many courses came up short).
--   event_list_made  its ingredients went on the shopping list.
--   event_shared     the menu left the app, as a picture or a link.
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
      'event_shared'
    )
  ) not valid;

alter table public.product_events validate constraint product_events_name_check;
