-- PIN-224: the course a recipe belongs to when you cook it for guests: starter, main, side and/or dessert. The event
-- menu (PIN-223) picks from it.
--   * recipe_cards.courses and recipes.courses: null = not checked yet; an empty list = checked, and no course fits
--     (a breakfast, a drink, a sauce, a snack). Only the server fills them: extract-recipe, save-recipe-edit,
--     label-recipe-diets and the backfill-courses admin function.
--   * A Library recipe gets and loses its courses exactly like its diets (20261127135000_recipe_diets): a save takes
--     the waiting answer or its Hub card's, and a change to the ingredient names clears it to be checked again.
--     Courses come from a model call of their own, so either label can arrive first, or without the other.
--
-- Expand only. remember_recipe_diets stays for the functions running until this deploy finishes; nothing calls it
-- after that, so a later migration can drop it.

alter table public.recipe_cards
  add column if not exists courses text[];
alter table public.recipe_cards
  drop constraint if exists recipe_cards_courses_known;
alter table public.recipe_cards
  add constraint recipe_cards_courses_known
  check (courses is null or courses <@ array['starter', 'main', 'side', 'dessert']);

alter table public.recipes
  add column if not exists courses text[];
alter table public.recipes
  drop constraint if exists recipes_courses_known;
alter table public.recipes
  add constraint recipes_courses_known
  check (courses is null or courses <@ array['starter', 'main', 'side', 'dessert']);

comment on column public.recipe_cards.courses is
  'PIN-224: when to serve it to guests (starter, main, side, dessert). Null = not checked; empty = checked, none fit.';
comment on column public.recipes.courses is
  'PIN-224: when to serve it to guests (starter, main, side, dessert). Null = not checked, also after the ingredients change; empty = checked, none fit.';

-- The backfill reads the rows still to check in id order.
create index if not exists recipe_cards_courses_pending_idx on public.recipe_cards (id) where courses is null;
create index if not exists recipes_courses_pending_idx on public.recipes (id) where courses is null;

-- ── Cleared when the ingredients change ────────────────────────────────────
create or replace function public.recipes_clear_stale_diets()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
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

-- ── Labelled when saved ────────────────────────────────────────────────────
alter table public.recipe_diets_pending
  add column if not exists courses text[],
  alter column diets drop not null;

comment on table public.recipe_diets_pending is
  'PIN-77, PIN-224: diets and courses an extraction found, waiting for the cook to save the recipe (picked up by the recipes insert trigger). Kept a day.';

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
  card_diets text[];
  card_courses text[];
begin
  v_key := public.recipe_ingredient_key(new.ingredients);
  if v_key is null or (new.diets is not null and new.courses is not null) then
    return new;
  end if;

  select p.diets, p.courses into found_diets, found_courses
  from public.recipe_diets_pending p
  where p.user_id = new.user_id and p.ingredient_key = v_key and p.created_at > now() - interval '1 day';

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
  return new;
end;
$$;

-- extract-recipe (service role) after each check: keep the answer for the save, and label a copy saved already.
-- Pass the label that was found; the other one is left as it is.
create or replace function public.remember_recipe_labels(
  p_user_id uuid,
  p_ingredients jsonb,
  p_diets text[] default null,
  p_courses text[] default null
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
  if p_user_id is null or v_key is null or (p_diets is null and p_courses is null) or cardinality(p_diets) > 16 then
    return 0;
  end if;
  delete from public.recipe_diets_pending where user_id = p_user_id and created_at <= now() - interval '1 day';
  insert into public.recipe_diets_pending as pending (user_id, ingredient_key, diets, courses)
  values (p_user_id, v_key, p_diets, p_courses)
  on conflict (user_id, ingredient_key) do update
    set diets = coalesce(excluded.diets, pending.diets),
        courses = coalesce(excluded.courses, pending.courses),
        created_at = now();

  update public.recipes r
  set diets = coalesce(r.diets, p_diets),
      courses = coalesce(r.courses, p_courses)
  where r.user_id = p_user_id
    and ((r.diets is null and p_diets is not null) or (r.courses is null and p_courses is not null))
    and r.created_at > now() - interval '1 day'
    and public.recipe_ingredient_key(r.ingredients) = v_key;
  get diagnostics labelled = row_count;
  return labelled;
end;
$$;

revoke all on function public.remember_recipe_labels(uuid, jsonb, text[], text[]) from public, anon, authenticated;
grant execute on function public.remember_recipe_labels(uuid, jsonb, text[], text[]) to service_role;
