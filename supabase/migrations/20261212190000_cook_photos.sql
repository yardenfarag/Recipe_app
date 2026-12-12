-- PIN-193, part 2: a photo of the cook's own dish, and how it turned out.
--
-- Both live on the cook (recipe_cooks). The recipe carries a copy of the latest photo, so the apps show it without a
-- second request, and whether the cook uses it as the cover. image_url stays the recipe's own picture: share links and
-- the Hub copy that column, so a cook's photo never reaches them, and "use the original" has something to go back to.
--
-- Expand only: new columns with defaults. Old builds ignore them.

alter table public.recipe_cooks
  add column if not exists photo_url text,
  add column if not exists verdict text;

alter table public.recipe_cooks drop constraint if exists recipe_cooks_verdict_known;
alter table public.recipe_cooks
  add constraint recipe_cooks_verdict_known check (verdict in ('up', 'down', 'skipped'));

comment on table public.recipe_cooks is
  'PIN-193: one row per time a cook marked a recipe cooked. Added by the trigger on recipes.last_cooked_at; read by its owner, who may only write the verdict.';
comment on column public.recipe_cooks.photo_url is
  'The cook''s photo of the dish, in recipe-thumbnails/photo/<user id>/. Written by the cook-photo function only.';
comment on column public.recipe_cooks.verdict is
  'Answer to "How did it turn out?": up, down, or skipped (the card was closed). Null: not asked yet.';

-- The one thing a client may change on a cook.
grant update (verdict) on public.recipe_cooks to authenticated;

drop policy if exists "Owners answer how their cooks turned out" on public.recipe_cooks;
create policy "Owners answer how their cooks turned out"
  on public.recipe_cooks for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter table public.recipes
  add column if not exists cook_photo_url text,
  add column if not exists cook_photo_is_cover boolean not null default false;

comment on column public.recipes.cook_photo_url is
  'PIN-193: the cook''s latest photo of this dish. Kept by the trigger on recipe_cooks.photo_url. Private: never copy it to a share or a Hub card.';
comment on column public.recipes.cook_photo_is_cover is
  'PIN-193: the owner''s apps show cook_photo_url in place of image_url.';

-- The latest cook that has a photo is the one the recipe shows. Security definer, so it works whoever writes the photo.
create or replace function public.recipe_cooks_show_photo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_photo text;
begin
  if new.recipe_id is null then
    return null;
  end if;
  select c.photo_url into v_photo
  from public.recipe_cooks c
  where c.recipe_id = new.recipe_id and c.photo_url is not null
  order by c.cooked_at desc, c.created_at desc
  limit 1;
  update public.recipes r
  set cook_photo_url = v_photo,
      cook_photo_is_cover = r.cook_photo_is_cover and v_photo is not null
  where r.id = new.recipe_id;
  return null;
end;
$$;

revoke all on function public.recipe_cooks_show_photo() from public, anon, authenticated;

drop trigger if exists recipe_cooks_show_photo on public.recipe_cooks;
create trigger recipe_cooks_show_photo
  after update of photo_url on public.recipe_cooks
  for each row
  when (old.photo_url is distinct from new.photo_url)
  execute function public.recipe_cooks_show_photo();
