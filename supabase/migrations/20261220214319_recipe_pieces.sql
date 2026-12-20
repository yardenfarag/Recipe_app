-- How many pieces a recipe makes, shown beside its servings: "4 servings · 20–25 nuggets".
--   * recipe_cards.pieces and recipes.pieces: {min, max, names: {en, he, es, ru, ar}}. {} = looked, and the recipe
--     doesn't say; null = not looked yet. Imports fill it (_shared/recipes/pieces.ts), and the admin function
--     backfill-pieces reads it from the steps of older recipes.
--   * A recipe saved without it (an app from before this) takes its card's, while the words are the same.
--   * A remix that changes both the amounts and the servings ("make it for 8") changes the pieces by as much.
--   * The 33 recipes whose servings were pieces until 20261220203741 get the count they had.
--
-- Expand only: old builds ignore it.

alter table public.recipe_cards add column if not exists pieces jsonb;
alter table public.recipes add column if not exists pieces jsonb;

create or replace function public.recipe_pieces_ok(p_pieces jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_pieces is null or p_pieces = '{}'::jsonb or coalesce(
    jsonb_typeof(p_pieces) = 'object'
    and jsonb_typeof(p_pieces -> 'min') = 'number'
    and jsonb_typeof(p_pieces -> 'max') = 'number'
    and jsonb_typeof(p_pieces -> 'names') = 'object'
    and (p_pieces ->> 'min')::numeric between 1 and 100000
    and (p_pieces ->> 'max')::numeric between (p_pieces ->> 'min')::numeric and 100000
    and length((p_pieces -> 'names')::text) <= 1000,
    false);
$$;

revoke all on function public.recipe_pieces_ok(jsonb) from public, anon;
-- Checked as the cook who saves the recipe; it only reads its argument.
grant execute on function public.recipe_pieces_ok(jsonb) to authenticated, service_role;

alter table public.recipe_cards drop constraint if exists recipe_cards_pieces_shape;
alter table public.recipe_cards add constraint recipe_cards_pieces_shape check (public.recipe_pieces_ok(pieces));
alter table public.recipes drop constraint if exists recipes_pieces_shape;
alter table public.recipes add constraint recipes_pieces_shape check (public.recipe_pieces_ok(pieces));

comment on column public.recipe_cards.pieces is
  'How many pieces it makes: {min, max, names by language}. {} = looked, it doesn''t say. Null = not looked.';
comment on column public.recipes.pieces is
  'How many pieces it makes: {min, max, names by language}. {} = looked, it doesn''t say. Null = not looked.';

create or replace function public.recipes_fill_pieces()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.pieces is null and new.original_url is not null and new.kitchen_original is null then
    select c.pieces into new.pieces
    from public.recipe_cards c
    where c.pieces is not null
      and c.hidden_at is null
      and c.servings = new.servings
      and c.canonical_key = public.recipe_card_canonical_key(new.platform, new.original_url)
      and public.recipe_words(c.ingredients, c.instructions) = public.recipe_words(new.ingredients, new.instructions)
    limit 1;
  end if;
  return new;
end;
$$;

revoke all on function public.recipes_fill_pieces() from public, anon, authenticated;

drop trigger if exists recipes_fill_pieces on public.recipes;
create trigger recipes_fill_pieces
  before insert on public.recipes
  for each row execute function public.recipes_fill_pieces();

-- Servings corrected on their own leave the pieces alone: the batch is the same.
create or replace function public.recipes_scale_pieces()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.pieces ? 'min' and new.pieces is not distinct from old.pieces
    and new.servings is distinct from old.servings and old.servings > 0
    and new.ingredients is distinct from old.ingredients
    -- A repair fills in a half-read recipe; it is the same batch.
    and new.extraction_status is not distinct from old.extraction_status then
    new.pieces := new.pieces || jsonb_build_object(
      'min', greatest(1, round((new.pieces ->> 'min')::numeric * new.servings / old.servings)),
      'max', greatest(1, round((new.pieces ->> 'max')::numeric * new.servings / old.servings)));
  end if;
  return new;
end;
$$;

revoke all on function public.recipes_scale_pieces() from public, anon, authenticated;

drop trigger if exists recipes_scale_pieces on public.recipes;
create trigger recipes_scale_pieces
  before update of servings, ingredients on public.recipes
  for each row execute function public.recipes_scale_pieces();

-- ── The recipes whose count is known ───────────────────────────────────────
do $$
declare
  v_cards integer;
  v_copies integer;
begin
  create temp table known_pieces (card_id uuid primary key, low integer, high integer, en text, he text, es text, ru text, ar text) on commit drop;
  insert into known_pieces values
    ('84a49085-cd17-4135-b5c5-34fc7d9b0ab8', 28, 28, 'arancini', 'כדורי אורז', 'arancini', 'аранчини', 'كرة أرانشيني'),
    ('8f0dd49e-a751-433d-bc03-96ad2e19a355', 24, 24, 'poppers', 'נגיסים', 'bocados', 'закусок', 'لقمة'),
    ('131f8cbf-d3db-4c78-938d-98a91b3e3c8d', 30, 30, 'meatballs', 'כדורי בשר', 'albóndigas', 'фрикаделек', 'كرة لحم'),
    ('7858d5e6-cc43-490c-a8ed-60f92f2ced09', 24, 24, 'falafel balls', 'כדורי פלאפל', 'faláfeles', 'шариков фалафеля', 'حبة فلافل'),
    ('36a5f72c-6a4f-439a-9a76-816df530c80d', 30, 30, 'bites', 'נגיסים', 'bocados', 'закусок', 'لقمة'),
    ('1416afb1-0939-4a8e-8171-87a215d09f15', 70, 70, 'mini puffs', 'פחזניות קטנות', 'bombitas', 'маленьких профитролей', 'قطعة شو صغيرة'),
    ('f60c919e-ea71-47f2-883c-fe079b72f32e', 12, 12, 'mini frittatas', 'פריטטות קטנות', 'mini frittatas', 'мини-фриттат', 'فريتاتا صغيرة'),
    ('bcd3deb3-b6c7-49f4-9d5a-6a80bb1f176a', 40, 40, 'small pastries', 'מאפים קטנים', 'dulces pequeños', 'маленьких пирожных', 'قطعة حلوى صغيرة'),
    ('995454d7-3ca7-49eb-8f9d-a1bd3936ed87', 22, 22, 'meatballs', 'כדורי בשר', 'albóndigas', 'фрикаделек', 'كرة لحم'),
    ('a1e22a07-c69b-4155-a746-ae4223f4e8b5', 24, 24, 'tortillas', 'טורטיות', 'tortillas', 'тортилий', 'خبزة تورتيلا'),
    ('70ee3ccf-f602-4b2d-b816-9744b5a8a148', 20, 20, 'chicken balls', 'כדורי עוף', 'bolitas de pollo', 'куриных шариков', 'كرة دجاج'),
    ('808b4a8b-f598-44db-a72f-6491462a187d', 25, 30, 'bites', 'נגיסים', 'bocados', 'закусок', 'لقمة'),
    ('1eb2dbcd-ee41-48f9-8ccd-da2996213dba', 22, 22, 'meatballs', 'כדורי בשר', 'albóndigas', 'фрикаделек', 'كرة لحم'),
    ('f0d5317f-7a4e-47d1-ba95-062039b18de7', 12, 12, 'bites', 'כדורים', 'bolitas', 'шариков', 'كرة'),
    ('737c635f-347d-4884-a8bd-3300a5b50ec6', 25, 30, 'latkes', 'לביבות', 'latkes', 'латкес', 'قرص لاتكس'),
    ('d04e6450-5656-47ed-b52a-a304ae10cc65', 20, 25, 'nuggets', 'נאגטס', 'nuggets', 'наггетсов', 'قطعة ناغتس'),
    ('69dd05d2-23b4-4bed-891c-83ba166e20ff', 16, 16, 'patties', 'קציצות', 'tortitas', 'котлет', 'قرصًا'),
    ('b096b8f9-12f8-4db9-bd3a-ad877c1cccf6', 14, 14, 'patties', 'קציצות', 'tortitas', 'котлет', 'قرصًا');

  -- Copies with the card's servings. One adapted to the cook's kitchen makes as many.
  update public.recipes r
  set pieces = jsonb_build_object('min', k.low, 'max', k.high,
        'names', jsonb_build_object('en', k.en, 'he', k.he, 'es', k.es, 'ru', k.ru, 'ar', k.ar))
  from known_pieces k
  join public.recipe_cards c on c.id = k.card_id
  where rtrim(r.original_url, '/') = rtrim(c.original_url, '/')
    and r.servings = c.servings
    and r.pieces is null;
  get diagnostics v_copies = row_count;

  -- Cottage Cheese and Olive Fritters: no card.
  update public.recipes
  set pieces = '{"min": 12, "max": 12, "names": {"en": "fritters", "he": "לביבות", "es": "tortitas", "ru": "оладий", "ar": "قرصًا"}}'
  where id = '7a67a5c8-0ac7-4d63-aa20-60db51805689' and servings = 3 and pieces is null;

  update public.recipe_cards c
  set pieces = jsonb_build_object('min', k.low, 'max', k.high,
        'names', jsonb_build_object('en', k.en, 'he', k.he, 'es', k.es, 'ru', k.ru, 'ar', k.ar))
  from known_pieces k
  where c.id = k.card_id and c.pieces is null;
  get diagnostics v_cards = row_count;

  raise notice 'pieces: % cards, % copies', v_cards, v_copies;
end;
$$;
