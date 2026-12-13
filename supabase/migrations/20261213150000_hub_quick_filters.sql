-- The Hub on the new home page (PIN-226): "Quick" and "Vegetarian" narrow the list, and a card knows whether its recipe
-- is already in the cook's Library, so its save button can show a check.
--
-- Expand only. hub_cards_for_cook and hub_cards_count get two optional parameters. They are dropped and made again
-- rather than added beside the old ones: with both, a call by name that fits either would be refused as ambiguous.
-- App builds already out leave the new parameters out and get the same answer as before.
--
-- p_max_minutes: only cards that take this long or less; a card with no time is left out, since it can't be promised
-- as quick. p_fits_diets: only cards checked to fit at least one of these diets.

drop function public.hub_cards_for_cook(text[], text[], text[], text[], text[], text, text, text[], text, integer, integer);

create function public.hub_cards_for_cook(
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
  where (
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

drop function public.hub_cards_count(text, text, text[]);

-- How many cards the search and filters find, so the Hub's total agrees with its list. Diets that only sort the list and
-- the avoid list don't count here.
create function public.hub_cards_count(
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
  where (
      p_platform is null
      or p_platform = 'all'
      or (p_platform in ('youtube', 'instagram', 'tiktok', 'facebook', 'web') and c.platform = p_platform)
    )
    and (p.search = '' or public.hub_card_matches_search(c.id, c.title, p.search))
    and (cardinality(p.tags) = 0 or c.tags && p.tags)
    and (p_max_minutes is null or c.estimated_time_minutes <= p_max_minutes)
    and (coalesce(cardinality(p_fits_diets), 0) = 0 or c.diets && p_fits_diets);
$fn$;

revoke all on function public.hub_cards_for_cook(text[], text[], text[], text[], text[], text, text, text[], text, integer, integer, integer, text[])
  from public;
revoke all on function public.hub_cards_count(text, text, text[], integer, text[]) from public;
grant execute on function public.hub_cards_for_cook(text[], text[], text[], text[], text[], text, text, text[], text, integer, integer, integer, text[])
  to anon, authenticated;
grant execute on function public.hub_cards_count(text, text, text[], integer, text[]) to anon, authenticated;

-- Which of these cards the caller already has, and as which recipe. The same match as find_library_recipe_id, for a
-- page of cards at once: each address is worked out once, not once per card.
create or replace function public.library_recipes_for_cards(p_card_ids uuid[])
returns table (card_id uuid, recipe_id uuid)
language sql
stable
security definer
set search_path = public
as $fn$
  with cards as (
    select c.id, c.original_url, public.recipe_card_canonical_key(c.platform, coalesce(c.canonical_url, c.original_url)) as card_key
    from public.recipe_cards c
    where c.id = any(p_card_ids[1:200])
  ),
  mine as materialized (
    select r.id, r.created_at, r.original_url, public.recipe_card_canonical_key(r.platform, r.original_url) as recipe_key
    from public.recipes r
    where r.user_id = auth.uid()
      and r.extraction_source is distinct from 'invented'
      and r.extraction_source is distinct from 'photo'
  )
  select distinct on (c.id) c.id, m.id
  from cards c
  join mine m on (c.card_key is not null and m.recipe_key = c.card_key)
    or (c.card_key is null and m.original_url = c.original_url)
  order by c.id, m.created_at asc, m.id asc;
$fn$;

comment on function public.library_recipes_for_cards(uuid[]) is
  'The caller''s saved recipes for these Hub cards (200 at most).';

revoke all on function public.library_recipes_for_cards(uuid[]) from public, anon;
grant execute on function public.library_recipes_for_cards(uuid[]) to authenticated;
