-- PIN-243: homemade treats for dogs and cats. `treat_for` says which pets a recipe is made for.
--   * Null = food for people, like everything from before this, so nothing needs a backfill. It is never an empty list.
--   * Only the server fills it. A Hub card gets it from the check that runs before it is public (hubModeration.ts), a
--     recipe with no card from the courses check.
--   * The Hub's lists, count and tags leave treats out here, so app versions already out never show one among the food for
--     people. hub_treats is the only list that has them.
--   * A treat fits no diet and no course: both are kept at an empty list, so nothing that picks by them can take it.
--
-- Expand only: the functions and apps running during the deploy keep working.

alter table public.recipe_cards
  add column if not exists treat_for text[];
alter table public.recipe_cards
  drop constraint if exists recipe_cards_treat_for_known;
alter table public.recipe_cards
  add constraint recipe_cards_treat_for_known
  check (treat_for is null or (cardinality(treat_for) between 1 and 2 and treat_for <@ array['dog', 'cat']));

alter table public.recipes
  add column if not exists treat_for text[];
alter table public.recipes
  drop constraint if exists recipes_treat_for_known;
alter table public.recipes
  add constraint recipes_treat_for_known
  check (treat_for is null or (cardinality(treat_for) between 1 and 2 and treat_for <@ array['dog', 'cat']));

comment on column public.recipe_cards.treat_for is
  'PIN-243: a homemade treat for these pets (dog, cat), not food for people. Null = food for people.';
comment on column public.recipes.treat_for is
  'PIN-243: a homemade treat for these pets (dog, cat), not food for people. Null = food for people.';

create index if not exists recipe_cards_treats_idx
  on public.recipe_cards (save_count desc, created_at desc, id) where treat_for is not null;

-- A card's labels are written by more than one background check, so the rule for them is kept here. `contains` stays:
-- people handle these foods too.
create or replace function public.recipe_cards_clear_treat_labels()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.diets := '{}';
  new.courses := '{}';
  return new;
end;
$$;

revoke all on function public.recipe_cards_clear_treat_labels() from public, anon, authenticated;

drop trigger if exists recipe_cards_clear_treat_labels on public.recipe_cards;
create trigger recipe_cards_clear_treat_labels
  before insert or update of diets, courses, treat_for on public.recipe_cards
  for each row
  when (new.treat_for is not null)
  execute function public.recipe_cards_clear_treat_labels();

-- ── Left out of everything that lists food ─────────────────────────────────
-- 20261213150000_hub_quick_filters, without treats.
create or replace function public.hub_cards_for_cook(
  p_diets text[] default null,
  p_allergens text[] default null,
  p_dislikes text[] default null,
  p_allergy_words text[] default null,
  p_dislike_words text[] default null,
  p_platform text default null,
  p_search text default null,
  p_tags text[] default null,
  p_sort text default 'popular',
  p_offset integer default 0,
  p_limit integer default 40,
  p_max_minutes integer default null,
  p_fits_diets text[] default null
)
returns setof public.recipe_cards
language sql
stable
security invoker
set search_path = public
as $fn$
  with params as (
    select
      coalesce(p_diets, '{}'::text[]) as diets,
      coalesce(p_allergens, '{}'::text[]) as allergens,
      coalesce(p_dislikes, '{}'::text[]) as dislikes,
      public.hub_avoid_words(p_allergy_words) as allergy_words,
      public.hub_avoid_words(p_dislike_words) as dislike_words,
      -- Same cleanup as the app: no LIKE wildcards, at most 80 characters.
      left(trim(regexp_replace(coalesce(p_search, ''), '[%_\\]', '', 'g')), 80) as search,
      coalesce(p_tags, '{}'::text[]) as tags,
      p_sort is not distinct from 'newest' as newest
  )
  select c.*
  from public.recipe_cards c
  cross join params p
  cross join lateral (
    -- The ingredient names, read only when the cook typed foods in.
    select case
      when cardinality(p.allergy_words) + cardinality(p.dislike_words) = 0 then ''
      else coalesce((
        select string_agg(lower(coalesce(e->>'name', '')), ' | ')
        from jsonb_array_elements(case when jsonb_typeof(c.ingredients) = 'array' then c.ingredients else '[]'::jsonb end) e
      ), '')
    end as names
  ) n
  where c.treat_for is null
    and (
      p_platform is null
      or p_platform = 'all'
      or (p_platform in ('youtube', 'instagram', 'tiktok', 'facebook', 'web') and c.platform = p_platform)
    )
    and (p.search = '' or public.hub_card_matches_search(c.id, c.title, p.search))
    and (cardinality(p.tags) = 0 or c.tags && p.tags)
    and (p_max_minutes is null or c.estimated_time_minutes <= p_max_minutes)
    and (coalesce(cardinality(p_fits_diets), 0) = 0 or c.diets && p_fits_diets)
  order by
    -- 1. Anything from the cook's allergies goes last.
    (
      coalesce(c.contains && p.allergens, false)
      or (cardinality(p.allergy_words) > 0 and public.hub_words_found(n.names, p.allergy_words) > 0)
    ) asc,
    -- 2. Cards that fit more of the cook's diets first.
    cardinality(array(
      select d from unnest(coalesce(c.diets, '{}'::text[])) d where d = any(p.diets)
    )) desc,
    -- 3. Fewer foods the cook doesn't like first.
    (
      cardinality(array(
        select k from unnest(coalesce(c.contains, '{}'::text[])) k where k = any(p.dislikes)
      ))
      + case when cardinality(p.dislike_words) > 0 then public.hub_words_found(n.names, p.dislike_words) else 0 end
    ) asc,
    case when p.newest then null else c.save_count end desc nulls last,
    c.created_at desc,
    c.id asc
  offset greatest(coalesce(p_offset, 0), 0)
  -- The app asks for one row more than a page (up to 3 pages on refresh) to know if more exist.
  limit least(greatest(coalesce(p_limit, 40), 1), 121);
$fn$;

-- 20261213150000_hub_quick_filters, without treats.
create or replace function public.hub_cards_count(
  p_platform text default null,
  p_search text default null,
  p_tags text[] default null,
  p_max_minutes integer default null,
  p_fits_diets text[] default null
)
returns integer
language sql
stable
security invoker
set search_path = public
as $fn$
  with params as (
    select
      left(trim(regexp_replace(coalesce(p_search, ''), '[%_\\]', '', 'g')), 80) as search,
      coalesce(p_tags, '{}'::text[]) as tags
  )
  select count(*)::integer
  from public.recipe_cards c, params p
  where c.treat_for is null
    and (
      p_platform is null
      or p_platform = 'all'
      or (p_platform in ('youtube', 'instagram', 'tiktok', 'facebook', 'web') and c.platform = p_platform)
    )
    and (p.search = '' or public.hub_card_matches_search(c.id, c.title, p.search))
    and (cardinality(p.tags) = 0 or c.tags && p.tags)
    and (p_max_minutes is null or c.estimated_time_minutes <= p_max_minutes)
    and (coalesce(cardinality(p_fits_diets), 0) = 0 or c.diets && p_fits_diets);
$fn$;

-- 20261127200000_hub_search_translations, without treats. Builds before PIN-180 (1.0.11) call this one.
create or replace function public.hub_cards(
  p_diets text[] default null,
  p_platform text default null,
  p_search text default null,
  p_tags text[] default null,
  p_sort text default 'popular',
  p_offset integer default 0,
  p_limit integer default 40
)
returns setof public.recipe_cards
language sql
stable
security invoker
set search_path = public
as $fn$
  with params as (
    select
      coalesce(p_diets, '{}'::text[]) as diets,
      -- Same cleanup as the app: no LIKE wildcards, at most 80 characters.
      left(trim(regexp_replace(coalesce(p_search, ''), '[%_\\]', '', 'g')), 80) as search,
      coalesce(p_tags, '{}'::text[]) as tags,
      p_sort is not distinct from 'newest' as newest
  )
  select c.*
  from public.recipe_cards c, params p
  where c.treat_for is null
    and (
      p_platform is null
      or p_platform = 'all'
      or (p_platform in ('youtube', 'instagram', 'tiktok', 'facebook', 'web') and c.platform = p_platform)
    )
    and (p.search = '' or public.hub_card_matches_search(c.id, c.title, p.search))
    and (cardinality(p.tags) = 0 or c.tags && p.tags)
  order by
    cardinality(array(
      select d from unnest(coalesce(c.diets, '{}'::text[])) d where d = any(p.diets)
    )) desc,
    case when p.newest then null else c.save_count end desc nulls last,
    c.created_at desc,
    c.id asc
  offset greatest(coalesce(p_offset, 0), 0)
  -- The app asks for one row more than a page (up to 3 pages on refresh) to know if more exist.
  limit least(greatest(coalesce(p_limit, 40), 1), 121);
$fn$;

-- 20261122230000_hub_facebook, without treats.
create or replace function public.hub_popular_tags(p_platform text default null, p_limit integer default 12)
returns table (tag text)
language sql
stable
security invoker
set search_path = public
as $fn$
  select t.tag
  from (
    select c.tags
    from public.recipe_cards c
    where c.treat_for is null
      and (
        p_platform is null
        or p_platform = 'all'
        or (p_platform in ('youtube', 'instagram', 'tiktok', 'facebook', 'web') and c.platform = p_platform)
      )
    order by c.save_count desc, c.created_at desc, c.id asc
    limit 200
  ) popular
  cross join lateral unnest(popular.tags) as t(tag)
  where length(trim(t.tag)) > 0
  group by t.tag
  order by count(*) desc, t.tag
  limit least(greatest(coalesce(p_limit, 12), 1), 50);
$fn$;

-- 0031_backfill_recipe_cards, without treats: a card made here would have no treat_for, and be food for people.
create or replace function public.backfill_recipe_cards()
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare
  before_count integer := 0;
  after_count integer := 0;
begin
  select count(*)::int into before_count from public.recipe_cards;

  with eligible as (
    select
      r.*,
      public.recipe_card_canonical_key(r.platform, r.original_url) as canonical_key,
      public.recipe_card_canonical_url(r.platform, r.original_url) as canonical_url
    from public.recipes r
    where r.platform in ('youtube', 'instagram', 'tiktok', 'web')
      and r.extraction_status = 'full'
      and r.extraction_source is distinct from 'invented'
      and r.extraction_source is distinct from 'photo'
      and r.original_url is not null
      and r.treat_for is null
      and length(trim(r.title)) > 0
      and jsonb_typeof(r.ingredients) = 'array'
      and jsonb_typeof(r.instructions) = 'array'
      and jsonb_array_length(r.ingredients) >= 2
      and jsonb_array_length(r.instructions) >= 2
  ),
  keyed as (
    select *
    from eligible
    where canonical_key is not null
  ),
  ranked as (
    select
      *,
      row_number() over (
        partition by canonical_key
        order by
          (image_url is not null and length(image_url) > 0) desc,
          created_at asc nulls last,
          id asc
      ) as pick_rank
    from keyed
  ),
  picked as (
    select * from ranked where pick_rank = 1
  ),
  counts as (
    select canonical_key, count(*)::int as save_count
    from keyed
    group by canonical_key
  )
  insert into public.recipe_cards (
    canonical_key,
    canonical_url,
    original_url,
    platform,
    title,
    image_url,
    source_video_url,
    ingredients,
    instructions,
    servings,
    calories,
    estimated_time_minutes,
    cost_estimate,
    effort_level,
    extraction_status,
    extraction_source,
    tags,
    source_language,
    save_count,
    updated_at
  )
  select
    p.canonical_key,
    p.canonical_url,
    p.canonical_url,
    p.platform,
    trim(p.title),
    p.image_url,
    p.source_video_url,
    p.ingredients,
    p.instructions,
    greatest(coalesce(p.servings, 1), 1),
    p.calories,
    p.estimated_time_minutes,
    case
      when p.cost_estimate in (chr(36), chr(36) || chr(36), chr(36) || chr(36) || chr(36))
      then p.cost_estimate
    end,
    case when p.effort_level in ('Easy', 'Medium', 'Hard') then p.effort_level end,
    'full',
    p.extraction_source,
    coalesce(p.tags, '{}'),
    coalesce(p.source_language, 'en'),
    c.save_count,
    now()
  from picked p
  join counts c using (canonical_key)
  on conflict (canonical_key) do update
    set
      save_count = excluded.save_count,
      image_url = coalesce(public.recipe_cards.image_url, excluded.image_url),
      updated_at = now();

  select count(*)::int into after_count from public.recipe_cards;
  return greatest(after_count - before_count, 0);
end;
$fn$;

-- 20261125200000_email_opt_out, where the day-3 nudge ("cook what you saved") names no treat, and a cook who saved only
-- treats gets none.
create or replace function public.nudge_candidates(
  p_kind text,
  p_limit int default 50,
  p_now timestamptz default now()
)
returns table (
  user_id uuid,
  email text,
  locale text,
  recipe_id uuid,
  recipe_title text,
  unsubscribe_token text,
  push_tokens text[],
  email_sent boolean,
  push_sent boolean
)
language sql
stable
security definer
set search_path = public, auth
as $$
  with params as (
    select case p_kind when 'day1' then interval '24 hours' when 'day3' then interval '72 hours' end as age
  ),
  due as (
    select
      u.id,
      case when u.email_confirmed_at is not null and not pr.email_opt_out then nullif(u.email::text, '') end as email,
      nullif(u.raw_user_meta_data ->> 'locale', '') as locale,
      pr.push_opt_out,
      u.created_at
    from auth.users u
    join public.profiles pr on pr.id = u.id
    cross join params
    where params.age is not null
      and u.created_at >= timestamptz '2026-11-23 00:00:00+00'
      and u.created_at <= p_now - params.age
      and u.created_at > p_now - params.age - interval '24 hours'
      and u.deleted_at is null
      and coalesce(u.is_anonymous, false) = false
      and not (pr.email_opt_out and pr.push_opt_out)
      and case p_kind
        when 'day1' then not exists (select 1 from public.recipes r where r.user_id = u.id)
        else exists (select 1 from public.recipes r where r.user_id = u.id and r.treat_for is null)
          and not exists (select 1 from public.recipes r where r.user_id = u.id and r.last_cooked_at is not null)
      end
  )
  select
    d.id,
    d.email,
    d.locale,
    pick.id,
    pick.title,
    public.email_unsubscribe_token(d.id),
    case when d.push_opt_out then '{}'::text[] else
      coalesce((select array_agg(t.token order by t.updated_at desc) from public.push_tokens t where t.user_id = d.id), '{}')
    end,
    exists (select 1 from public.nudge_sends s where s.user_id = d.id and s.kind = p_kind and s.channel = 'email'),
    exists (select 1 from public.nudge_sends s where s.user_id = d.id and s.kind = p_kind and s.channel = 'push')
  from due d
  left join lateral (
    select r.id, r.title
    from public.recipes r
    where p_kind = 'day3' and r.user_id = d.id and r.treat_for is null
    order by r.created_at desc
    limit 1
  ) pick on true
  where (
      d.email is not null
      and not exists (select 1 from public.nudge_sends s where s.user_id = d.id and s.kind = p_kind and s.channel = 'email')
    )
    or (
      not d.push_opt_out
      and exists (select 1 from public.push_tokens t where t.user_id = d.id)
      and not exists (select 1 from public.nudge_sends s where s.user_id = d.id and s.kind = p_kind and s.channel = 'push')
    )
  order by d.created_at
  limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;

-- ── The treats ─────────────────────────────────────────────────────────────
-- Most saved first. p_pet left out means treats for either pet.
create or replace function public.hub_treats(
  p_pet text default null,
  p_offset integer default 0,
  p_limit integer default 40
)
returns setof public.recipe_cards
language sql
stable
security invoker
set search_path = public
as $fn$
  select c.*
  from public.recipe_cards c
  where c.treat_for is not null
    and (p_pet is null or p_pet = any(c.treat_for))
  order by c.save_count desc, c.created_at desc, c.id asc
  offset greatest(coalesce(p_offset, 0), 0)
  -- The same cap as hub_cards_for_cook.
  limit least(greatest(coalesce(p_limit, 40), 1), 121);
$fn$;

comment on function public.hub_treats(text, integer, integer) is
  'PIN-243: the Hub''s treats for dogs and cats, the only list that has them.';

revoke all on function public.hub_treats(text, integer, integer) from public;
grant execute on function public.hub_treats(text, integer, integer) to anon, authenticated;

-- ── Saved from the Hub ─────────────────────────────────────────────────────
-- 20261122210000_ai_recipe_images, with treat_for.
create or replace function public.claim_recipe_card(p_card_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  uid uuid;
  card public.recipe_cards%rowtype;
  existing_id uuid;
  new_id uuid;
begin
  uid := auth.uid();
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  perform public.ensure_user_profile(uid);

  select * into card
  from public.recipe_cards
  where id = p_card_id;

  if not found then
    raise exception 'card_not_found';
  end if;

  existing_id := public.find_library_recipe_id(uid, p_card_id);
  if existing_id is not null then
    return existing_id;
  end if;

  insert into public.recipes (
    user_id,
    title,
    original_url,
    platform,
    image_url,
    image_generated,
    source_video_url,
    ingredients,
    instructions,
    servings,
    calories,
    nutrition,
    estimated_time_minutes,
    cost_estimate,
    effort_level,
    extraction_status,
    extraction_source,
    tags,
    source_language,
    is_favorite,
    migrated_from_guest,
    appliances,
    treat_for
  )
  values (
    uid,
    card.title,
    coalesce(card.canonical_url, card.original_url),
    card.platform,
    card.image_url,
    card.image_generated,
    card.source_video_url,
    card.ingredients,
    card.instructions,
    card.servings,
    card.calories,
    card.nutrition,
    card.estimated_time_minutes,
    card.cost_estimate,
    card.effort_level,
    card.extraction_status,
    card.extraction_source,
    card.tags,
    coalesce(card.source_language, 'en'),
    false,
    false,
    card.appliances,
    card.treat_for
  )
  returning id into new_id;

  return new_id;
end;
$fn$;

-- ── Kept when the ingredients change ───────────────────────────────────────
create or replace function public.recipes_clear_stale_diets()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A treat stays a treat, and is never checked for diets or courses.
  if new.treat_for is not null then
    new.diets := '{}';
    new.courses := '{}';
    return new;
  end if;
  if public.recipe_ingredient_key(new.ingredients) is distinct from public.recipe_ingredient_key(old.ingredients) then
    if new.diets is not distinct from old.diets then
      new.diets := null;
    end if;
    if new.courses is not distinct from old.courses then
      new.courses := null;
    end if;
  end if;
  return new;
end;
$$;

-- The labels too, so a late answer can't put a diet or a course on a treat.
drop trigger if exists recipes_clear_stale_diets on public.recipes;
create trigger recipes_clear_stale_diets
  before update of ingredients, diets, courses, treat_for on public.recipes
  for each row
  execute function public.recipes_clear_stale_diets();

-- ── Labelled when saved ────────────────────────────────────────────────────
alter table public.recipe_diets_pending
  add column if not exists treat_for text[];

create or replace function public.recipes_fill_diets()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
  found_diets text[];
  found_courses text[];
  found_treat_for text[];
  card_diets text[];
  card_courses text[];
begin
  -- A card's treat label goes by the address alone: other ingredients don't make it food for people.
  if new.treat_for is null and new.original_url is not null then
    select c.treat_for into new.treat_for
    from public.recipe_cards c
    where c.treat_for is not null
      and c.canonical_key = public.recipe_card_canonical_key(new.platform, new.original_url)
    limit 1;
  end if;

  v_key := public.recipe_ingredient_key(new.ingredients);
  if new.treat_for is null and v_key is not null and (new.diets is null or new.courses is null) then
    select p.diets, p.courses, p.treat_for into found_diets, found_courses, found_treat_for
    from public.recipe_diets_pending p
    where p.user_id = new.user_id and p.ingredient_key = v_key and p.created_at > now() - interval '1 day';
    new.treat_for := found_treat_for;

    if (found_diets is null or found_courses is null) and new.original_url is not null then
      select c.diets, c.courses into card_diets, card_courses
      from public.recipe_cards c
      where (c.diets is not null or c.courses is not null)
        and c.canonical_key = public.recipe_card_canonical_key(new.platform, new.original_url)
        and public.recipe_ingredient_key(c.ingredients) = v_key
      limit 1;
    end if;

    new.diets := coalesce(new.diets, found_diets, card_diets);
    new.courses := coalesce(new.courses, found_courses, card_courses);
  end if;

  if new.treat_for is not null then
    new.diets := '{}';
    new.courses := '{}';
  end if;
  return new;
end;
$$;

-- 20261213120000_recipe_courses, with p_treat_for. Dropped and made again: with both, a call by name that fits either
-- would be refused as ambiguous. The functions running until this deploy finishes leave the new parameter out.
drop function if exists public.remember_recipe_labels(uuid, jsonb, text[], text[]);

-- extract-recipe (service role) after each check: keep the answer for the save, and label a copy saved already.
-- Pass the label that was found; the other one is left as it is. A treat's label comes with the courses.
create or replace function public.remember_recipe_labels(
  p_user_id uuid,
  p_ingredients jsonb,
  p_diets text[] default null,
  p_courses text[] default null,
  p_treat_for text[] default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := public.recipe_ingredient_key(p_ingredients);
  labelled integer;
begin
  if p_treat_for is not null then
    p_diets := '{}';
    p_courses := '{}';
  end if;
  if p_user_id is null or v_key is null or (p_diets is null and p_courses is null) or cardinality(p_diets) > 16 then
    return 0;
  end if;
  delete from public.recipe_diets_pending where user_id = p_user_id and created_at <= now() - interval '1 day';
  insert into public.recipe_diets_pending as pending (user_id, ingredient_key, diets, courses, treat_for)
  values (p_user_id, v_key, p_diets, p_courses, p_treat_for)
  on conflict (user_id, ingredient_key) do update
    set diets = coalesce(excluded.diets, pending.diets),
        courses = coalesce(excluded.courses, pending.courses),
        -- The courses check also says whether it is a treat, so its latest answer stands.
        treat_for = case when excluded.courses is null then pending.treat_for else excluded.treat_for end,
        created_at = now();

  update public.recipes r
  set diets = coalesce(r.diets, p_diets),
      courses = coalesce(r.courses, p_courses),
      treat_for = coalesce(r.treat_for, p_treat_for)
  where r.user_id = p_user_id
    and (
      (r.diets is null and p_diets is not null)
      or (r.courses is null and p_courses is not null)
      or (r.treat_for is null and p_treat_for is not null)
    )
    and r.created_at > now() - interval '1 day'
    and public.recipe_ingredient_key(r.ingredients) = v_key;
  get diagnostics labelled = row_count;
  return labelled;
end;
$$;

revoke all on function public.remember_recipe_labels(uuid, jsonb, text[], text[], text[]) from public, anon, authenticated;
grant execute on function public.remember_recipe_labels(uuid, jsonb, text[], text[], text[]) to service_role;
