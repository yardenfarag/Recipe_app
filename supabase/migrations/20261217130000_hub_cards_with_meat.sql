-- "Meat" on the avoid list (all meat and poultry, as Hebrew's "בשר" means it). A cook who typed it as an allergy still
-- got beef and chicken at the top of the Hub, because no card said it has meat.
--
-- recipe_cards.contains gets one more key, 'meat'. New cards get it from the diets check (withMeat in recipeDiets.ts);
-- this fills in the stored ones the same way: a recipe that was checked and isn't pescatarian has meat or poultry in
-- it. A few have neither and only an unclear stock or filling, which is the safe mistake for an allergy.
--
-- Data only, and running it again changes nothing. updated_at stays: the recipes themselves didn't change. Apps
-- already out don't know the key and ignore it.

update public.recipe_cards
set contains = array_append(contains, 'meat')
where contains is not null
  and diets is not null
  and not 'pescatarian' = any (diets)
  and not 'meat' = any (contains);

-- Labelled pescatarian, with meat in the ingredient list (the app's word list over every card, 17 December 2026).
update public.recipe_cards
set contains = array_append(contains, 'meat')
where contains is not null
  and not 'meat' = any (contains)
  and id in (
    '05952043-5e7b-463f-b2f0-dea01f5b8e86', -- Easy Egg Wraps (Carnivore, Keto)
    '3a9988d9-9a63-4088-ae52-efe1d9ecd921', -- Thai Shrimp Soup {Paleo, Whole30, Keto}
    '5329fc60-e4ef-43c0-8092-3bf4deae5294', -- Salsa de aguacate
    '7e53a8fc-21b5-4853-9013-33a07fc5a108', -- Keto Shrimp Scampi with Zoodles
    '84a49085-cd17-4135-b5c5-34fc7d9b0ab8', -- Airfryer Mushroom Arancini Balls
    'afaf5260-fd27-46f8-841a-14c200a0e0ed', -- Keto Pizza
    'c160897a-0a21-4d1f-970e-4fe756e11a12', -- לביבות ירק ביתיות וזהובות
    'd4a69206-4a4f-435c-80c4-759e32ec997b' -- Chimichurri Steak Salad
  );
