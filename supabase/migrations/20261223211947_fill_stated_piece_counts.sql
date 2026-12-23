-- Hub cards whose own page or post says how many pieces the recipe makes, but whose saved steps don't. The pass that
-- filled `pieces` for older recipes (backfill-pieces) read only the saved title and steps, so it stored {} for them.
--
-- The counts were read on 23 December 2026 from the original pages and captions of the 142 visible cards without a
-- count whose titles name something made in pieces. None is estimated. Two are read off what the source says rather
-- than quoted: the egg bites are 3 servings of 2 muffins each, and the stuffed cookies divide their filling into 12.
--
-- Only `pieces` changes, and only where it is still {} and the servings are the ones that were read.

do $$
declare
  v_cards integer;
  v_copies integer;
begin
  create temp table piece_names (key text primary key, names jsonb not null) on commit drop;
  insert into piece_names (key, names) values
    ('cookies',  '{"en":"cookies","he":"עוגיות","es":"galletas","ru":"печений","ar":"قطع كوكيز"}'),
    ('muffins',  '{"en":"muffins","he":"מאפינס","es":"muffins","ru":"маффинов","ar":"قطع مافن"}'),
    ('pancakes', '{"en":"pancakes","he":"פנקייקים","es":"tortitas","ru":"панкейков","ar":"قطع بان كيك"}'),
    ('brownies', '{"en":"brownies","he":"בראוניז","es":"brownies","ru":"брауни","ar":"قطع براونيز"}'),
    ('patties',  '{"en":"patties","he":"קציצות","es":"tortitas de salmón","ru":"котлет","ar":"أقراص"}');

  create temp table pieces_fix (
    card_id uuid primary key, servings integer not null, low integer not null, high integer not null, key text not null
  ) on commit drop;
  insert into pieces_fix (card_id, servings, low, high, key) values
    ('05075c05-c1e2-4769-bd2b-0ca7dc4dabcc', 12, 12, 12, 'brownies'), -- Vegan Gluten-Free Black Bean Brownies: "12 (brownies)"
    ('2989859c-9c28-4744-9b07-46c7c60d8421', 40, 40, 40, 'cookies'),  -- Zitronen-Crinkle-Cookies: "ca. 40 Stück"
    ('35ac084a-bf94-43a2-8ded-cc0d747fe061', 7, 14, 14, 'patties'),   -- Easy Salmon Patties: "Yield: 14 patties"
    ('5845350e-6cd0-4937-92d8-dfd908867b70', 8, 8, 8, 'pancakes'),    -- Paleo Pancakes with Almond Flour: "makes 8 pancakes"
    ('74ca8101-9c41-4e0b-b8dd-6548304b3149', 3, 6, 6, 'muffins'),     -- Egg Bites: 3 servings, "Serving Size 2 Egg Muffins"
    ('82199b15-555a-4739-b527-ac0ec20ab961', 4, 4, 4, 'muffins'),     -- Protein chocolate muffins: "בחלוקה ל-4 מאפינס גדולים"
    ('88ec0202-8f1b-4976-91c7-65d1ffd2355e', 12, 8, 12, 'cookies'),   -- White Chocolate Chip Cookies: "8-12 cookies"
    ('8c99a611-1a29-4e95-832b-173efe5959b1', 55, 50, 60, 'cookies'),  -- Snowy cookies: "50-60 עוגיות"
    ('8d2b483a-a105-4972-b482-8b8341576617', 8, 8, 8, 'cookies'),     -- Giant Biscoff cookies: "8 cookies aproximadamente"
    ('a0e5a6a3-f8da-402b-b42b-3094658794cf', 18, 18, 18, 'cookies'),  -- Chocolate Cake Mix Cookies: "18 (Cookies)"
    ('a3590643-628c-495d-91e9-83ea87c687eb', 16, 15, 16, 'cookies'),  -- Scoopable Cookie Pie: "Yields: 15-16 Chunky Cookies"
    ('a7294171-eb9a-45e3-839f-d53dba624fa8', 5, 4, 6, 'pancakes'),    -- Gluten Free Pancakes: "Makes 4-6 pancakes"
    ('b2fbc37b-0e56-4af7-b527-cee3d1d321f0', 12, 10, 12, 'muffins'),  -- Chocolate chip muffins: "10-12 מאפינס"
    ('c85e745e-ddd1-426c-b618-362ae0d6ae72', 12, 12, 12, 'pancakes'), -- Easy pancakes: "Makes 12"
    ('cdab283d-7b90-4195-ba47-c6cb4d343837', 13, 13, 13, 'muffins'),  -- Cheese and biscuit muffins: "13 יחידות"
    ('d0996609-0bb9-4a6a-8b0b-477bc773b8ce', 10, 10, 10, 'muffins'),  -- Paleo Zucchini Muffins: "10 muffins"
    ('dc4b1dac-5de4-4184-82d4-1d5bcebe36e1', 6, 5, 6, 'cookies'),     -- Bakery-Style Cookies: "Makes 5-6 large cookies"
    ('e2293401-924f-4e6b-b5e9-d9b361f51138', 12, 12, 12, 'muffins'),  -- Blueberry banana muffins: "Will make 12 yummy muffins"
    ('f001fbf3-1d51-4eaa-add1-fe64d38efeb6', 12, 12, 12, 'cookies'),  -- Cookies & Cream Stuffed Cookies: filling "divided into 12 portions"
    ('f006e93f-0174-45fa-8521-67651c7aa3a8', 6, 6, 6, 'pancakes'),    -- Pancake con gocce di cioccolato: "per 6 pancake"
    ('f532b8a3-e53f-46e9-8378-e3146dcc9809', 8, 8, 8, 'pancakes'),    -- Paleo Apple-Cinnamon Pancakes: "About 8 small pancakes"
    ('f761322c-554e-4849-a2e0-b1d0f913981a', 24, 24, 24, 'cookies');  -- Perfect Sugar Cookies: "approximately 24 three-inch cookies"

  update public.recipe_cards c
  set pieces = jsonb_build_object('min', f.low, 'max', f.high, 'names', n.names), updated_at = now()
  from pieces_fix f
  join piece_names n on n.key = f.key
  where c.id = f.card_id and c.servings = f.servings and c.pieces = '{}'::jsonb;
  get diagnostics v_cards = row_count;

  -- Saved copies that are still the card's recipe take its count: same link, servings and ingredients, not changed by
  -- the cook. This also reaches a few copies of cards that had a count already.
  update public.recipes r
  set pieces = c.pieces
  from public.recipe_cards c
  where r.pieces = '{}'::jsonb
    and r.original_url is not null
    and not r.own_version
    and c.canonical_key = public.recipe_card_canonical_key(r.platform, r.original_url)
    and c.hidden_at is null
    and c.pieces ? 'min'
    and r.servings = c.servings
    and public.recipe_ingredient_key(r.ingredients) = public.recipe_ingredient_key(c.ingredients);
  get diagnostics v_copies = row_count;

  raise notice 'Piece counts filled: % Hub cards, % saved copies', v_cards, v_copies;
end;
$$;
