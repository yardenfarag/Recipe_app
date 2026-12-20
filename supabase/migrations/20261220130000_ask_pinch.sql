-- PIN-65: Ask Pinch. A signed-in cook types what they want and the ask-recipe function writes the recipe.
--   * 'ask_read' joins the daily AI caps: every reading of an ask counts once (40 a day, a clarified ask counts 2).
--   * recipes.inspired_by: the web pages an Ask recipe was written from. Null on every other recipe.
-- Expand only: old app builds never send the column and never read it.

-- ── Daily cap ──────────────────────────────────────────────────────────────
-- Same as 20261127135000_recipe_diets.sql plus 'ask_read'.
alter table public.ai_usage_daily
  drop constraint if exists ai_usage_daily_action_check;

alter table public.ai_usage_daily
  add constraint ai_usage_daily_action_check
  check (action in (
    'substitution', 'translation', 'fridge_match', 'content_gate', 'remix', 'extract_attempt',
    'recipe_edit', 'pantry_scan', 'recipe_diets', 'ask_read'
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
    'ask_read'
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

-- ── Where an Ask recipe came from ─────────────────────────────────────────
alter table public.recipes
  add column if not exists inspired_by jsonb;

alter table public.recipes
  drop constraint if exists recipes_inspired_by_shape;

alter table public.recipes
  add constraint recipes_inspired_by_shape
  check (inspired_by is null or (jsonb_typeof(inspired_by) = 'array' and jsonb_array_length(inspired_by) <= 3));

comment on column public.recipes.inspired_by is
  'PIN-65: the web pages an Ask Pinch recipe was written from, as [{"site","url"}], at most 3. [] = an Ask recipe '
  'written without web sources. null = not an Ask recipe. Only the site name and link are kept, nothing from the page.';
