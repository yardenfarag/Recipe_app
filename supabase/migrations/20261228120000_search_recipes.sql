-- PIN-118: a cook searches their Library by meaning (ADR 053).
--
--   * search_recipes: the cook's own recipes nearest to a search vector. The search-library function makes the vector
--     and calls this as the cook.
--   * Daily cap: 'library_search', one for every search that reaches the model.
--
-- Expand only.

-- ── The search ─────────────────────────────────────────────────────────────
-- Runs as the caller, so row level security applies as well as the user_id below. It compares every recipe of the
-- cook's, which is exact, and a few hundred rows at most for nearly everyone (recipe_embeddings_user_idx).
create or replace function public.search_recipes(
  p_embedding extensions.vector,
  p_model text,
  p_min_score double precision,
  p_limit integer
)
returns table (recipe_id uuid, score double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  -- Materialized, so no vector is compared before its model is checked: two of different lengths would be an error.
  with mine as materialized (
    select e.recipe_id, e.embedding
    from public.recipe_embeddings e
    where e.user_id = (select auth.uid()) and e.model = p_model
  ),
  near as (
    select m.recipe_id, 1 - (m.embedding operator(extensions.<=>) p_embedding) as score from mine m
  )
  select n.recipe_id, n.score
  from near n
  where n.score >= p_min_score
  order by n.score desc, n.recipe_id
  limit least(greatest(p_limit, 1), 500);
$$;

comment on function public.search_recipes(extensions.vector, text, double precision, integer) is
  'PIN-118: the caller''s own recipes nearest in meaning to a search vector, best first.';

revoke all on function public.search_recipes(extensions.vector, text, double precision, integer) from public, anon, authenticated;
grant execute on function public.search_recipes(extensions.vector, text, double precision, integer) to authenticated;

-- ── Daily caps ─────────────────────────────────────────────────────────────
-- Same as 20261221140000_recipe_chat_speak.sql plus 'library_search'.
alter table public.ai_usage_daily
  drop constraint if exists ai_usage_daily_action_check;

alter table public.ai_usage_daily
  add constraint ai_usage_daily_action_check
  check (action in (
    'substitution', 'translation', 'fridge_match', 'content_gate', 'remix', 'extract_attempt',
    'recipe_edit', 'pantry_scan', 'recipe_diets', 'ask_read',
    'chat_question', 'chat_photo', 'chat_rejected_photo', 'chat_attempt', 'chat_suggest', 'chat_vote', 'chat_report',
    'chat_fixed', 'chat_speak', 'library_search'
  ));

create or replace function public.reserve_daily_ai_usage(
  p_user_id uuid,
  p_action text,
  p_usage_date date,
  p_limit int
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  new_count int;
begin
  if p_action not in (
    'substitution',
    'translation',
    'fridge_match',
    'content_gate',
    'remix',
    'extract_attempt',
    'recipe_edit',
    'pantry_scan',
    'recipe_diets',
    'ask_read',
    'chat_question',
    'chat_photo',
    'chat_rejected_photo',
    'chat_attempt',
    'chat_suggest',
    'chat_vote',
    'chat_report',
    'chat_fixed',
    'chat_speak',
    'library_search'
  ) then
    raise exception 'invalid_action';
  end if;
  if p_usage_date is null then raise exception 'invalid_usage_date'; end if;
  if p_limit is null or p_limit < 1 then raise exception 'invalid_limit'; end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'profile_not_found';
  end if;

  insert into public.ai_usage_daily (user_id, action, usage_date, usage_count, updated_at)
  values (p_user_id, p_action, p_usage_date, 1, now())
  on conflict (user_id, action, usage_date) do update
    set usage_count = public.ai_usage_daily.usage_count + 1,
        updated_at = now()
    where public.ai_usage_daily.usage_count < p_limit
  returning usage_count into new_count;

  return coalesce(new_count, -1);
end;
$$;
