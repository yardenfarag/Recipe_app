-- PIN-231: notes on a recipe that looks wrong ("2 tablespoons of salt looks like a lot for 500 g of beef"), found by a
-- check that runs while a recipe is imported.
--   * recipe_cards.check_notes and recipes.check_notes: null = not checked; an empty list = checked and nothing to
--     say, or the cook dismissed what it said. Otherwise up to three {kind, message, translations: {en, he, …}}.
--   * The check usually finishes with the import, and then the apps save its notes with the recipe. When it finishes
--     later, remember_recipe_check puts them on the Hub card and the cook's copy, or keeps them for a save to come.
--   * Any change to the words of the recipe clears its notes: they were about the old words.
--
-- Expand only.

alter table public.recipe_cards
  add column if not exists check_notes jsonb;
alter table public.recipe_cards
  drop constraint if exists recipe_cards_check_notes_shape;
alter table public.recipe_cards
  add constraint recipe_cards_check_notes_shape
  check (check_notes is null or (jsonb_typeof(check_notes) = 'array' and jsonb_array_length(check_notes) <= 3));

alter table public.recipes
  add column if not exists check_notes jsonb;
alter table public.recipes
  drop constraint if exists recipes_check_notes_shape;
alter table public.recipes
  add constraint recipes_check_notes_shape
  check (check_notes is null or (jsonb_typeof(check_notes) = 'array' and jsonb_array_length(check_notes) <= 3));

comment on column public.recipe_cards.check_notes is
  'PIN-231: what looks wrong in the recipe, as [{kind, message, translations}]. Null = not checked, also after its text changes; empty = nothing to say.';
comment on column public.recipes.check_notes is
  'PIN-231: what looks wrong in the recipe, as [{kind, message, translations}]. Null = not checked, also after its text changes; empty = nothing to say, or dismissed by the cook.';

-- ── Cleared when the recipe changes ────────────────────────────────────────
create or replace function public.clear_stale_check_notes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.check_notes is not null and new.check_notes is not distinct from old.check_notes
    and public.recipe_words(new.ingredients, new.instructions)
      is distinct from public.recipe_words(old.ingredients, old.instructions) then
    new.check_notes := null;
  end if;
  return new;
end;
$$;

revoke all on function public.clear_stale_check_notes() from public, anon, authenticated;

drop trigger if exists recipes_clear_stale_check_notes on public.recipes;
create trigger recipes_clear_stale_check_notes
  before update of ingredients, instructions on public.recipes
  for each row execute function public.clear_stale_check_notes();

drop trigger if exists recipe_cards_clear_stale_check_notes on public.recipe_cards;
create trigger recipe_cards_clear_stale_check_notes
  before update of ingredients, instructions on public.recipe_cards
  for each row execute function public.clear_stale_check_notes();

-- ── Filled in when the recipe is saved ─────────────────────────────────────
-- A check that finished before the save waits here, next to the labels. recipe_diets_pending is keyed by ingredient
-- names; check_words are the exact words checked, because a note can be about an amount or a step.
alter table public.recipe_diets_pending
  add column if not exists check_words jsonb,
  add column if not exists check_notes jsonb;

comment on table public.recipe_diets_pending is
  'PIN-77, PIN-224, PIN-231: diets, courses and check notes an extraction found, waiting for the cook to save the recipe (picked up by the recipes insert triggers). Kept a day.';

create or replace function public.recipes_fill_check_notes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_words jsonb;
begin
  -- Adapted to the kitchen before it was saved: notes that came along are about the recipe before that.
  if new.kitchen_original is not null then
    new.check_notes := null;
    return new;
  end if;
  if new.check_notes is not null then
    return new;
  end if;

  v_words := public.recipe_words(new.ingredients, new.instructions);
  select p.check_notes into new.check_notes
  from public.recipe_diets_pending p
  where p.user_id = new.user_id
    and p.ingredient_key = public.recipe_ingredient_key(new.ingredients)
    and p.check_words = v_words
    and p.created_at > now() - interval '1 day';

  if new.check_notes is null and new.original_url is not null then
    select c.check_notes into new.check_notes
    from public.recipe_cards c
    where c.check_notes is not null
      and c.canonical_key = public.recipe_card_canonical_key(new.platform, new.original_url)
      and public.recipe_words(c.ingredients, c.instructions) = v_words
    limit 1;
  end if;
  return new;
end;
$$;

revoke all on function public.recipes_fill_check_notes() from public, anon, authenticated;

drop trigger if exists recipes_fill_check_notes on public.recipes;
create trigger recipes_fill_check_notes
  before insert on public.recipes
  for each row execute function public.recipes_fill_check_notes();

-- extract-recipe (service role), once the check is done: on the Hub card, kept for the cook's save, and on a copy
-- saved already. Only where the words are the ones checked, and nowhere a check has answered before.
create or replace function public.remember_recipe_check(
  p_ingredients jsonb,
  p_instructions jsonb,
  p_notes jsonb,
  p_user_id uuid default null,
  p_card_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := public.recipe_ingredient_key(p_ingredients);
  v_words jsonb := public.recipe_words(p_ingredients, p_instructions);
  noted integer := 0;
begin
  if v_key is null or p_notes is null or jsonb_typeof(p_notes) <> 'array' then
    return 0;
  end if;

  if p_card_id is not null then
    update public.recipe_cards c
    set check_notes = p_notes
    where c.id = p_card_id
      and c.check_notes is null
      and public.recipe_words(c.ingredients, c.instructions) = v_words;
  end if;

  if p_user_id is not null then
    delete from public.recipe_diets_pending where user_id = p_user_id and created_at <= now() - interval '1 day';
    insert into public.recipe_diets_pending as pending (user_id, ingredient_key, check_words, check_notes)
    values (p_user_id, v_key, v_words, p_notes)
    on conflict (user_id, ingredient_key) do update
      set check_words = excluded.check_words,
          check_notes = excluded.check_notes,
          created_at = now();

    update public.recipes r
    set check_notes = p_notes
    where r.user_id = p_user_id
      and r.check_notes is null
      and r.kitchen_original is null
      and r.created_at > now() - interval '1 day'
      and public.recipe_words(r.ingredients, r.instructions) = v_words;
    get diagnostics noted = row_count;
  end if;
  return noted;
end;
$$;

revoke all on function public.remember_recipe_check(jsonb, jsonb, jsonb, uuid, uuid) from public, anon, authenticated;
grant execute on function public.remember_recipe_check(jsonb, jsonb, jsonb, uuid, uuid) to service_role;
