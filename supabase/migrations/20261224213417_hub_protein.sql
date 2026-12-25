-- The Hub by protein (PIN-166): a filter for a high protein serving, and a sort with the most protein first.
--
-- Expand only. hub_cards_for_cook and hub_cards_count get one optional parameter, and p_sort also takes 'protein'. As in
-- 20261213150000_hub_quick_filters they are dropped and made again, because two versions would make a call by name
-- ambiguous. App builds already out leave the parameter out and get the same answer as before.

-- Grams of protein in one serving, rounded the way the recipe page shows it (proteinPerServing in
-- shared/lib/recipeNutrition.ts). NULL when there is no estimate: such a card isn't promised as high in protein.
create function public.protein_per_serving(p_calories integer, p_nutrition jsonb, p_servings integer)
returns integer
language sql
immutable
set search_path = ''
as $fn$
  select case
    when p_calories is null or jsonb_typeof(p_nutrition -> 'protein_g') is distinct from 'number' then null
    else round((p_nutrition ->> 'protein_g')::numeric / greatest(coalesce(p_servings, 1), 1))::integer
  end;
$fn$;

revoke all on function public.protein_per_serving(integer, jsonb, integer) from public;
grant execute on function public.protein_per_serving(integer, jsonb, integer) to anon, authenticated, service_role;

drop function public.hub_cards_for_cook(text[], text[], text[], text[], text[], text, text, text[], text, integer, integer, integer, text[]);
drop function public.hub_cards_count(text, text, text[], integer, text[]);

-- 20261217150000_pet_treats, plus protein.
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
  p_fits_diets text[] default null,
  p_min_protein integer default null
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
    and (p_min_protein is null or public.protein_per_serving(c.calories, c.nutrition, c.servings) >= p_min_protein)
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
    case when p_sort = 'protein' then public.protein_per_serving(c.calories, c.nutrition, c.servings) end desc nulls last,
    case when p.newest then null else c.save_count end desc nulls last,
    c.created_at desc,
    c.id asc
  offset greatest(coalesce(p_offset, 0), 0)
  -- The app asks for one row more than a page (up to 3 pages on refresh) to know if more exist.
  limit least(greatest(coalesce(p_limit, 40), 1), 121);
$fn$;

-- 20261217150000_pet_treats, plus protein.
create function public.hub_cards_count(
  p_platform text default null,
  p_search text default null,
  p_tags text[] default null,
  p_max_minutes integer default null,
  p_fits_diets text[] default null,
  p_min_protein integer default null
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
    and (coalesce(cardinality(p_fits_diets), 0) = 0 or c.diets && p_fits_diets)
    and (p_min_protein is null or public.protein_per_serving(c.calories, c.nutrition, c.servings) >= p_min_protein);
$fn$;

revoke all on function public.hub_cards_for_cook(text[], text[], text[], text[], text[], text, text, text[], text, integer, integer, integer, text[], integer) from public;
revoke all on function public.hub_cards_count(text, text, text[], integer, text[], integer) from public;
grant execute on function public.hub_cards_for_cook(text[], text[], text[], text[], text[], text, text, text[], text, integer, integer, integer, text[], integer) to anon, authenticated;
grant execute on function public.hub_cards_count(text, text, text[], integer, text[], integer) to anon, authenticated;
