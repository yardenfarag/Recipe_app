-- PIN-227: which platform labels a recipe's original post as made with AI (ADR 041). The apps show "Made with AI" on
-- such a recipe, and say who labelled the post.
--   * Null = no label found, also for everything imported before this. It doesn't mean the post is real.
--   * extract-recipe reads the label with the post and the apps save it with the recipe. A recipe saved from the Hub
--     takes its card's: the trigger covers claim_recipe_card and app versions that don't know the column.
--
-- Expand only.

alter table public.recipe_cards
  add column if not exists ai_label text;
alter table public.recipe_cards
  drop constraint if exists recipe_cards_ai_label_known;
alter table public.recipe_cards
  add constraint recipe_cards_ai_label_known check (ai_label in ('youtube', 'instagram', 'tiktok'));

alter table public.recipes
  add column if not exists ai_label text;
alter table public.recipes
  drop constraint if exists recipes_ai_label_known;
alter table public.recipes
  add constraint recipes_ai_label_known check (ai_label in ('youtube', 'instagram', 'tiktok'));

comment on column public.recipe_cards.ai_label is
  'PIN-227: the platform that labels the original post as made with AI. Null = no label found, not "not AI".';
comment on column public.recipes.ai_label is
  'PIN-227: the platform that labels the original post as made with AI. Null = no label found, not "not AI".';

create or replace function public.recipes_fill_ai_label()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select c.ai_label into new.ai_label
  from public.recipe_cards c
  where c.canonical_key = public.recipe_card_canonical_key(new.platform, new.original_url)
    and c.ai_label is not null
  limit 1;
  return new;
end;
$$;

revoke all on function public.recipes_fill_ai_label() from public, anon, authenticated;

drop trigger if exists recipes_fill_ai_label on public.recipes;
create trigger recipes_fill_ai_label
  before insert on public.recipes
  for each row
  when (new.ai_label is null and new.original_url is not null)
  execute function public.recipes_fill_ai_label();
