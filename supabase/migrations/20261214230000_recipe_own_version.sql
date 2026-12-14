-- "Your version": whether a saved recipe was changed from what the cook saved, by adapting it to their kitchen, by a
-- remix or by hand. The Library shows one small mark for it.
--
-- A trigger keeps it, so store builds already on phones, which know nothing about it, are marked too. The apps apply the
-- same rule before the save comes back (shared/lib/ownVersion.ts).
--
-- Expand only: a new column with a default. Old builds ignore it.

alter table public.recipes
  add column if not exists own_version boolean not null default false;

comment on column public.recipes.own_version is
  'True once the ingredients or steps differ from what was saved (adapted, remixed or edited). Kept by the trigger recipes_mark_own_version; false again when the cook goes back to the original.';

-- What we know about the past: only an adaptation to the kitchen left a trace. Earlier remixes and edits did not.
-- Before the trigger exists, so it changes nothing else.
update public.recipes set own_version = true where kitchen_adapted_summary is not null and not own_version;

-- What a cook reads in an ingredient list. Grams and spoons are worked out in the background, so they don't count. Nor
-- do headings and the order of the rows: fill-ingredient-parts puts old recipes under headings on its own.
create or replace function public.recipe_words(p_ingredients jsonb, p_instructions jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_array(
    (select jsonb_agg(jsonb_build_array(btrim(i.value ->> 'name'), i.value -> 'quantity', btrim(coalesce(i.value ->> 'unit', '')))
                      order by btrim(i.value ->> 'name'), i.value -> 'quantity', btrim(coalesce(i.value ->> 'unit', '')))
       from jsonb_array_elements(case when jsonb_typeof(p_ingredients) = 'array' then p_ingredients else '[]'::jsonb end) i),
    (select jsonb_agg(btrim(s.value ->> 'text') order by s.ordinality)
       from jsonb_array_elements(case when jsonb_typeof(p_instructions) = 'array' then p_instructions else '[]'::jsonb end) with ordinality s)
  );
$$;

revoke all on function public.recipe_words(jsonb, jsonb) from public, anon;
-- recipes_mark_own_version runs as the cook, so they need it (it only reads its arguments).
grant execute on function public.recipe_words(jsonb, jsonb) to authenticated, service_role;

create or replace function public.recipes_mark_own_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.extraction_source = 'manual' then
    -- Written by the cook: all of it is theirs, so there is no other version to tell it from.
    new.own_version := false;
  elsif new.kitchen_adapted_summary is not null then
    new.own_version := true;
  elsif tg_op = 'INSERT' then
    -- A guest's recipe moving to their account, or a restored backup, brings its mark.
    new.own_version := coalesce(new.own_version, false);
  elsif old.kitchen_original is not null and new.kitchen_original is null
    and public.recipe_words(new.ingredients, new.instructions)
      = public.recipe_words(old.kitchen_original -> 'ingredients', old.kitchen_original -> 'instructions') then
    new.own_version := false;
  elsif old.extraction_status = 'partial' then
    -- Filling in what the link didn't have is finishing the recipe, not changing it.
    new.own_version := old.own_version;
  elsif public.recipe_words(new.ingredients, new.instructions)
    is distinct from public.recipe_words(old.ingredients, old.instructions) then
    new.own_version := true;
  end if;
  return new;
end;
$$;

revoke all on function public.recipes_mark_own_version() from public, anon, authenticated;

-- Not on own_version itself: undoing a remix puts the text back and then clears the mark.
drop trigger if exists recipes_mark_own_version on public.recipes;
create trigger recipes_mark_own_version
  before insert or update of ingredients, instructions, kitchen_adapted_summary, kitchen_original on public.recipes
  for each row execute function public.recipes_mark_own_version();
