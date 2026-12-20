-- Recipes that make a number of pieces were saved as if each piece were a serving: "20-25 nuggets" from 500 g of
-- chicken was 23 servings. The import now works out how many people the batch feeds (CALORIE_RULES in
-- _shared/extraction/recipeExtraction.ts). This gives the recipes saved before that the same.
--
-- The list was read by hand on 20 December 2026 from every recipe of 9 servings or more: 18 Hub cards and 15 saved
-- recipes, all bites a person eats several of. Cookies, muffins, rolls and the like keep their count: one is a portion.
--
-- Only the servings change. Calories and nutrition are totals for the whole recipe, so they stay, and what a person
-- eats is now a real portion. The exception is Smoked Salmon Cucumber Bites: its page says 6 kcal a piece, 180 for
-- all 30, and the import took the 180 for one serving (5,400 in all). Its protein was wrong the same way.
--
-- A row changes only while it still has the number that was read. No meal plan or event used any of them.

do $$
declare
  v_cards integer;
  v_copies integer;
  v_own integer;
begin
  create temp table servings_fix (card_id uuid primary key, pieces integer not null, people integer not null) on commit drop;
  insert into servings_fix (card_id, pieces, people) values
    ('84a49085-cd17-4135-b5c5-34fc7d9b0ab8', 28, 6),  -- Airfryer Mushroom Arancini Balls
    ('8f0dd49e-a751-433d-bc03-96ad2e19a355', 24, 6),  -- Deer Tenderloin Poppers
    ('131f8cbf-d3db-4c78-938d-98a91b3e3c8d', 30, 4),  -- Eggless Whole 30 Chicken Breakfast Meatballs
    ('7858d5e6-cc43-490c-a8ed-60f92f2ced09', 24, 6),  -- How to Make Falafel
    ('36a5f72c-6a4f-439a-9a76-816df530c80d', 30, 10), -- Jalapeño Jelly Bites
    ('1416afb1-0939-4a8e-8171-87a215d09f15', 70, 10), -- Masa choux para 70 bombitas
    ('f60c919e-ea71-47f2-883c-fe079b72f32e', 12, 6),  -- Mini Chickpea Flour Frittatas (two a serving on its page)
    ('bcd3deb3-b6c7-49f4-9d5a-6a80bb1f176a', 40, 10), -- Mutzenmandeln
    ('995454d7-3ca7-49eb-8f9d-a1bd3936ed87', 22, 4),  -- Paleo Ground Lamb Meatballs
    ('a1e22a07-c69b-4155-a746-ae4223f4e8b5', 24, 6),  -- Puffy Handmade Tortillas
    ('70ee3ccf-f602-4b2d-b816-9744b5a8a148', 20, 5),  -- Sage & Onion Chicken Balls
    ('808b4a8b-f598-44db-a72f-6491462a187d', 30, 6),  -- Smoked Salmon Cucumber Bites
    ('1eb2dbcd-ee41-48f9-8ccd-da2996213dba', 22, 8),  -- Whole30 Meatballs in Red Sauce
    ('f0d5317f-7a4e-47d1-ba95-062039b18de7', 12, 4),  -- Pumpkin and oat bites
    ('737c635f-347d-4884-a8bd-3300a5b50ec6', 28, 6),  -- Potato latkes
    ('d04e6450-5656-47ed-b52a-a304ae10cc65', 23, 4),  -- Chicken nuggets
    ('69dd05d2-23b4-4bed-891c-83ba166e20ff', 16, 4),  -- Sweet potato and cheese patties
    ('b096b8f9-12f8-4db9-bd3a-ad877c1cccf6', 14, 3);  -- Broccoli and cottage cheese patties

  -- Saved copies, found by the link they share with the card. The original kept beside an adapted copy too.
  update public.recipes r
  set servings = f.people,
      kitchen_original = case
        when r.kitchen_original ->> 'servings' = f.pieces::text
          then jsonb_set(r.kitchen_original, '{servings}', to_jsonb(f.people))
        else r.kitchen_original
      end
  from servings_fix f
  join public.recipe_cards c on c.id = f.card_id
  where rtrim(r.original_url, '/') = rtrim(c.original_url, '/')
    and r.servings = f.pieces;
  get diagnostics v_copies = row_count;

  -- Cottage Cheese and Olive Fritters, 12 small ones: saved from a recipe with no card.
  update public.recipes r
  set servings = 3,
      kitchen_original = case
        when r.kitchen_original ->> 'servings' = '12' then jsonb_set(r.kitchen_original, '{servings}', '3')
        else r.kitchen_original
      end
  where r.id = '7a67a5c8-0ac7-4d63-aa20-60db51805689'
    and r.servings = 12;
  get diagnostics v_own = row_count;

  update public.recipe_cards c
  set servings = f.people, updated_at = now()
  from servings_fix f
  where c.id = f.card_id and c.servings = f.pieces;
  get diagnostics v_cards = row_count;

  update public.recipe_cards
  set calories = 180, nutrition = null, updated_at = now()
  where id = '808b4a8b-f598-44db-a72f-6491462a187d' and calories = 5400;

  raise notice 'servings, not pieces: % cards, % saved recipes', v_cards, v_copies + v_own;
end;
$$;
