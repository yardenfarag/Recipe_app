-- Pinch's guess for the amounts a source left out (ADR 047).
--
-- A guess sits on its ingredient: {"name": "milk", "quantity": 0, "unit": "", "guess": {"metric": …, "spoons": …}}.
-- The quantity stays 0, so nothing that compares recipes (recipe_words, recipe_ingredient_key, recipe_content_key)
-- sees a change: a recipe isn't marked as the cook's own version, and keeps its labels, notes and translations.
--
-- fill-recipe-estimates fills recipes and Hub cards that have blank amounts, 20 of each every 10 minutes.
--
-- Expand only: older apps ignore `guess` and show the blank as before.

alter table public.recipes add column if not exists amounts_tried_at timestamptz;
alter table public.recipe_cards add column if not exists amounts_tried_at timestamptz;

comment on column public.recipes.amounts_tried_at is
  'When fill-recipe-estimates last guessed this row''s blank amounts. Null: not yet, or the ingredients changed since.';
comment on column public.recipe_cards.amounts_tried_at is
  'When fill-recipe-estimates last guessed this card''s blank amounts. Null: not yet, or the ingredients changed since.';

-- An ingredient with no amount, not "to taste", and no guess. The same rule as blankAmountRows (amountGuess.ts).
create or replace function public.recipe_has_blank_amounts(p_ingredients jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select exists (
    select 1
    from jsonb_array_elements(case when jsonb_typeof(p_ingredients) = 'array' then p_ingredients else '[]'::jsonb end) i
    where jsonb_typeof(i.value) = 'object'
      and btrim(coalesce(i.value ->> 'name', '')) <> ''
      and jsonb_typeof(i.value -> 'guess') is distinct from 'object'
      and lower(btrim(coalesce(i.value ->> 'unit', ''))) not in
        ('to taste', 'al gusto', 'au goût', 'nach geschmack', 'לפי הטעם', 'по вкусу', 'حسب الذوق')
      and not exists (
        select 1
        from (values (i.value -> 'quantity'), (i.value -> 'metric' -> 'quantity'), (i.value -> 'spoons' -> 'quantity')) a(amount)
        where jsonb_typeof(a.amount) = 'number' and (a.amount #>> '{}')::numeric > 0
      )
  );
$$;

-- Which rows the sweep takes. Not a recipe the cook wrote (they left it blank themselves), not a pet treat, and not
-- one whose servings are still to be estimated (servingsLookUnstated): a guess is for the servings.
create or replace function public.wants_amount_guesses(
  p_ingredients jsonb, p_status text, p_source text, p_treat_for text[], p_servings integer, p_calories integer, p_estimated timestamptz
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_status = 'full'
    and p_source is distinct from 'manual'
    and p_treat_for is null
    and (p_estimated is not null or p_servings > 1 or (p_calories >= 20 and p_calories < 1500))
    and public.recipe_has_blank_amounts(p_ingredients);
$$;

create or replace function public.recipe_amounts_version(p_ingredients jsonb, p_servings integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select md5(p_ingredients::text || ' for ' || p_servings);
$$;

create or replace function public.with_amount_guesses(p_ingredients jsonb, p_guesses jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    case when jsonb_typeof(p_guesses -> (i.position - 1)::text) = 'object'
      then i.value || jsonb_build_object('guess', p_guesses -> (i.position - 1)::text)
      else i.value end
    order by i.position), p_ingredients)
  from jsonb_array_elements(p_ingredients) with ordinality i(value, position);
$$;

create or replace function public.recipes_with_blank_amounts(p_table text, p_limit integer)
returns table (id uuid, title text, servings integer, ingredients jsonb, instructions jsonb, version text)
language sql
stable
security definer
set search_path = ''
as $$
  (select c.id, c.title, c.servings, c.ingredients, c.instructions, public.recipe_amounts_version(c.ingredients, c.servings)
   from public.recipe_cards c
   where p_table = 'recipe_cards' and c.amounts_tried_at is null
     and public.wants_amount_guesses(c.ingredients, c.extraction_status, c.extraction_source, c.treat_for, c.servings, c.calories, c.estimates_tried_at)
   order by c.created_at desc
   limit least(greatest(p_limit, 0), 100))
  union all
  (select r.id, r.title, r.servings, r.ingredients, r.instructions, public.recipe_amounts_version(r.ingredients, r.servings)
   from public.recipes r
   where p_table = 'recipes' and r.amounts_tried_at is null and r.recalc_pending = '{}'
     and public.wants_amount_guesses(r.ingredients, r.extraction_status, r.extraction_source, r.treat_for, r.servings, r.calories, r.estimates_tried_at)
   order by r.created_at desc
   limit least(greatest(p_limit, 0), 100));
$$;

-- Puts the guesses on their rows, {"0": {"metric": …, "spoons": …}, …} by 0-based row, and marks the recipe tried. Only
-- while it is still the one they were made for (`version`), and nothing but `guess` is written. {} only marks it.
create or replace function public.save_amount_guesses(p_table text, p_id uuid, p_version text, p_guesses jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_table = 'recipe_cards' then
    update public.recipe_cards
    set ingredients = public.with_amount_guesses(ingredients, p_guesses), amounts_tried_at = now()
    where id = p_id and public.recipe_amounts_version(ingredients, servings) = p_version;
  elsif p_table = 'recipes' then
    update public.recipes
    set ingredients = public.with_amount_guesses(ingredients, p_guesses), amounts_tried_at = now()
    where id = p_id and public.recipe_amounts_version(ingredients, servings) = p_version;
  else
    raise exception 'unknown_table';
  end if;
  return found;
end;
$$;

-- Other ingredients, or guesses an older app dropped when it saved: the row is due again.
create or replace function public.reset_amounts_tried()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.amounts_tried_at is not null and new.amounts_tried_at is not distinct from old.amounts_tried_at
    and public.recipe_has_blank_amounts(new.ingredients)
    and (not public.recipe_has_blank_amounts(old.ingredients)
      or public.recipe_words(new.ingredients, null) is distinct from public.recipe_words(old.ingredients, null)) then
    new.amounts_tried_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists recipes_reset_amounts_tried on public.recipes;
create trigger recipes_reset_amounts_tried
  before update of ingredients on public.recipes
  for each row execute function public.reset_amounts_tried();
drop trigger if exists recipe_cards_reset_amounts_tried on public.recipe_cards;
create trigger recipe_cards_reset_amounts_tried
  before update of ingredients on public.recipe_cards
  for each row execute function public.reset_amounts_tried();

revoke all on function public.recipe_has_blank_amounts(jsonb) from public, anon;
revoke all on function public.wants_amount_guesses(jsonb, text, text, text[], integer, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.recipe_amounts_version(jsonb, integer) from public, anon, authenticated;
revoke all on function public.with_amount_guesses(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.recipes_with_blank_amounts(text, integer) from public, anon, authenticated;
revoke all on function public.save_amount_guesses(text, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.reset_amounts_tried() from public, anon, authenticated;
-- The trigger runs it as the cook who saves the recipe; it only reads its argument.
grant execute on function public.recipe_has_blank_amounts(jsonb) to authenticated, service_role;
grant execute on function public.wants_amount_guesses(jsonb, text, text, text[], integer, integer, timestamptz) to service_role;
grant execute on function public.recipes_with_blank_amounts(text, integer) to service_role;
grant execute on function public.save_amount_guesses(text, uuid, text, jsonb) to service_role;

do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'pinch-fill-recipe-estimates') then
    perform cron.unschedule('pinch-fill-recipe-estimates');
  end if;
  perform cron.schedule(
    'pinch-fill-recipe-estimates',
    '*/10 * * * *',
    $job$
      select public.call_edge_function('fill-recipe-estimates', 'x-email-cron-secret', 'email_cron_secret')
      where exists (
        select 1 from public.recipe_cards
        where extraction_status = 'full' and estimates_tried_at is null
          and (calories is null or calories < 20 or estimated_time_minutes is null
            or cost_estimate is null or effort_level is null or tags = '{}'
            or (servings <= 1 and calories >= 1500))
      ) or exists (
        select 1 from public.recipes
        where extraction_status = 'full' and estimates_tried_at is null and recalc_pending = '{}'
          and (calories is null or calories < 20 or estimated_time_minutes is null
            or cost_estimate is null or effort_level is null or tags = '{}'
            or (servings <= 1 and calories >= 1500))
      ) or exists (select 1 from public.recipes_with_blank_amounts('recipe_cards', 1))
        or exists (select 1 from public.recipes_with_blank_amounts('recipes', 1));
    $job$
  );
end;
$schedule$;
