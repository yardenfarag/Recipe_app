-- A recipe that still has blank amounts after a try is tried again: up to three times, an hour apart (ADR 047).
--
-- The first version of the sweep threw away good guesses for food that is weighed (chicken, pasta), and marked the row
-- tried. A call that failed did the same. Rows from before this start at 0 tries, so all of them are due again.
--
-- Expand only: the functions keep their signatures.

alter table public.recipes add column if not exists amounts_tries smallint not null default 0;
alter table public.recipe_cards add column if not exists amounts_tries smallint not null default 0;

comment on column public.recipes.amounts_tries is
  'How often fill-recipe-estimates guessed amounts for these ingredients. It stops at 3 when some stay blank.';
comment on column public.recipe_cards.amounts_tries is
  'How often fill-recipe-estimates guessed amounts for these ingredients. It stops at 3 when some stay blank.';

create or replace function public.recipes_with_blank_amounts(p_table text, p_limit integer)
returns table (id uuid, title text, servings integer, ingredients jsonb, instructions jsonb, version text)
language sql
stable
security definer
set search_path = ''
as $$
  (select c.id, c.title, c.servings, c.ingredients, c.instructions, public.recipe_amounts_version(c.ingredients, c.servings)
   from public.recipe_cards c
   where p_table = 'recipe_cards' and (c.amounts_tried_at is null or (c.amounts_tries < 3 and c.amounts_tried_at < now() - interval '1 hour'))
     and public.wants_amount_guesses(c.ingredients, c.extraction_status, c.extraction_source, c.treat_for, c.servings, c.calories, c.estimates_tried_at)
   order by c.amounts_tried_at nulls first, c.created_at desc
   limit least(greatest(p_limit, 0), 100))
  union all
  (select r.id, r.title, r.servings, r.ingredients, r.instructions, public.recipe_amounts_version(r.ingredients, r.servings)
   from public.recipes r
   where p_table = 'recipes' and (r.amounts_tried_at is null or (r.amounts_tries < 3 and r.amounts_tried_at < now() - interval '1 hour')) and r.recalc_pending = '{}'
     and public.wants_amount_guesses(r.ingredients, r.extraction_status, r.extraction_source, r.treat_for, r.servings, r.calories, r.estimates_tried_at)
   order by r.amounts_tried_at nulls first, r.created_at desc
   limit least(greatest(p_limit, 0), 100));
$$;

create or replace function public.save_amount_guesses(p_table text, p_id uuid, p_version text, p_guesses jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_table = 'recipe_cards' then
    update public.recipe_cards
    set ingredients = public.with_amount_guesses(ingredients, p_guesses), amounts_tried_at = now(), amounts_tries = amounts_tries + 1
    where id = p_id and public.recipe_amounts_version(ingredients, servings) = p_version;
  elsif p_table = 'recipes' then
    update public.recipes
    set ingredients = public.with_amount_guesses(ingredients, p_guesses), amounts_tried_at = now(), amounts_tries = amounts_tries + 1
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
    new.amounts_tries := 0;
  end if;
  return new;
end;
$$;
