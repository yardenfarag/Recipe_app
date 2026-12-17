begin;

create extension if not exists pgtap with schema extensions;
select plan(34);

-- PIN-243 (migration 20261217150000_pet_treats): homemade treats for dogs and cats are in the Hub, but nothing that lists
-- food for people returns one, and a recipe never loses the label.

insert into auth.users (id, email, email_confirmed_at)
values
  ('24300000-0000-4000-8000-0000000000a1', 'treats-a@pinch.invalid', now()),
  ('24300000-0000-4000-8000-0000000000a2', 'treats-b@pinch.invalid', now());
insert into public.profiles (id, email)
values ('24300000-0000-4000-8000-0000000000a1', 'treats-a@pinch.invalid')
on conflict (id) do nothing;

-- The treats are the most saved cards there are, so a list that forgot them would show them first.
insert into public.recipe_cards (
  id, canonical_key, canonical_url, original_url, platform, title, ingredients, instructions, servings,
  extraction_status, extraction_source, tags, save_count, created_at, estimated_time_minutes, treat_for, diets, courses, hidden_at
)
select ('24300000-0000-4000-8000-00000000000' || n)::uuid, 'web:https://treats.example/' || n, 'https://treats.example/' || n,
       'https://treats.example/' || n, 'web', title, jsonb_build_array(jsonb_build_object('name', food, 'quantity', 1, 'unit', '')),
       '[{"step": 1, "text": "Bake."}]', 2, 'full', 'web', array[tag], saves, '2026-12-01'::timestamptz + n * interval '1 day', 10,
       pets, array['vegan'], array['dessert'], case when hidden then now() end
from (values
  (1, 'Zqtreat for people', 'apples', 'zqpeople', 900001, null::text[], false),
  (2, 'Zqtreat dog biscuits', 'pumpkin', 'zqpets', 900005, array['dog'], false),
  (3, 'Zqtreat tuna bites', 'tuna', 'zqpets', 900004, array['cat'], false),
  (4, 'Zqtreat for both, older', 'salmon', 'zqpets', 900003, array['dog', 'cat'], false),
  (5, 'Zqtreat for both, newer', 'turkey', 'zqpets', 900003, array['dog', 'cat'], false),
  (6, 'Zqtreat hidden', 'liver', 'zqpets', 900009, array['dog'], true)
) as card(n, title, food, tag, saves, pets, hidden);

-- What may be stored ---------------------------------------------------------------------------
select is((select array_agg(distinct diets::text || courses::text) from public.recipe_cards where treat_for is not null and title like 'Zqtreat%'),
          array['{}{}'], 'a treat card has no diets and no courses, whatever was written');
select is((select diets from public.recipe_cards where title = 'Zqtreat for people'), array['vegan'], 'a card for people keeps its own');
select throws_ok($$ update public.recipe_cards set treat_for = '{}' where title = 'Zqtreat for people' $$, '23514', null,
                 'a card: never an empty list');
select throws_ok($$ update public.recipe_cards set treat_for = array['hamster'] where title = 'Zqtreat for people' $$, '23514', null,
                 'a card: only dogs and cats');
update public.recipe_cards set diets = array['vegan'], contains = array['fish'], courses = array['main'] where title = 'Zqtreat tuna bites';
select results_eq($$ select diets, contains, courses from public.recipe_cards where title = 'Zqtreat tuna bites' $$,
                  $$ values ('{}'::text[], array['fish'], '{}'::text[]) $$, 'a later label check keeps only the foods');

-- Guests ---------------------------------------------------------------------------------------
set local role anon;
select is(array(select title from public.hub_cards_for_cook(p_search => 'Zqtreat')), array['Zqtreat for people'],
          'the Hub list: no treats');
select is(array(select title from public.hub_cards_for_cook(p_tags => array['zqpets', 'zqpeople'])), array['Zqtreat for people'],
          'nor by a tag');
select is(array(select title from public.hub_cards_for_cook(p_limit => 1)), array['Zqtreat for people'],
          'nor first, as the most saved');
select is(public.hub_cards_count(p_search => 'Zqtreat'), 1, 'the count: no treats');
select is(array(select title from public.hub_cards(p_search => 'Zqtreat')), array['Zqtreat for people'], 'the list older apps call: no treats');
select is((select count(*)::int from public.hub_popular_tags('web', 50) where tag = 'zqpets'), 0, 'the tag filters: no treat tags');

select is(array(select title from public.hub_treats() where title like 'Zqtreat%'),
          array['Zqtreat dog biscuits', 'Zqtreat tuna bites', 'Zqtreat for both, newer', 'Zqtreat for both, older'],
          'treats: most saved first, then newest, without food for people or a hidden card');
select is((select count(*)::int from public.hub_treats(p_limit => 121) where treat_for is null), 0, 'only treats');
select is(array(select title from public.hub_treats(p_pet => 'cat') where title like 'Zqtreat%'),
          array['Zqtreat tuna bites', 'Zqtreat for both, newer', 'Zqtreat for both, older'], 'treats for cats, also the shared ones');
select is((select count(*)::int from public.hub_treats(p_pet => 'dog') where not 'dog' = any(treat_for)), 0, 'treats for dogs: only theirs');
select is(array(select title from public.hub_treats(p_offset => 1, p_limit => 2)),
          array['Zqtreat tuna bites', 'Zqtreat for both, newer'], 'a page of treats');
select throws_ok($$ insert into public.recipe_cards (canonical_key, canonical_url, original_url, platform, title, treat_for)
                    values ('web:x', 'x', 'x', 'web', 'x', array['dog']) $$, '42501', null, 'a client cannot add a treat card');
reset role;

-- The cap ------------------------------------------------------------------------------------
insert into public.recipe_cards (canonical_key, canonical_url, original_url, platform, title, treat_for)
select 'web:https://many-treats.example/' || n, 'https://many-treats.example/' || n, 'https://many-treats.example/' || n, 'web', 'Many', array['dog']
from generate_series(1, 130) n;
select is((select count(*)::int from public.hub_treats(p_limit => 5000)), 121, 'at most 121 treats at once');

-- Signed in ------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"24300000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);

select is(array(select title from public.hub_cards_for_cook(p_search => 'Zqtreat')), array['Zqtreat for people'],
          'a signed-in cook: no treats in the list');
select is(array(select title from public.hub_treats(p_pet => 'cat', p_limit => 1)), array['Zqtreat tuna bites'], 'and the same treats');
update public.recipe_cards set treat_for = null where title = 'Zqtreat dog biscuits';
select is((select treat_for from public.recipe_cards where title = 'Zqtreat dog biscuits'), array['dog'],
          'a client cannot take the label off a card');

-- Saved from the Hub. In its own statement: a statement doesn't see the rows its functions add.
create temp table claimed as
select public.claim_recipe_card('24300000-0000-4000-8000-000000000002') as treat,
       public.claim_recipe_card('24300000-0000-4000-8000-000000000001') as food;
select results_eq($$ select treat_for, diets, courses from public.recipes where id = (select treat from claimed) $$,
                  $$ values (array['dog'], '{}'::text[], '{}'::text[]) $$, 'a saved treat is still a treat');
select is((select treat_for from public.recipes where id = (select food from claimed)), null::text[], 'food for people is not');

-- Edited.
update public.recipes set ingredients = '[{"name": "carrot", "quantity": 1, "unit": ""}]' where id = (select treat from claimed);
select results_eq($$ select treat_for, diets, courses from public.recipes where id = (select treat from claimed) $$,
                  $$ values (array['dog'], '{}'::text[], '{}'::text[]) $$, 'new ingredients keep the label, and nothing is checked again');
update public.recipes set ingredients = '[{"name": "carrot", "quantity": 1, "unit": ""}]' where id = (select food from claimed);
select results_eq($$ select treat_for, diets, courses from public.recipes where id = (select food from claimed) $$,
                  $$ values (null::text[], null::text[], null::text[]) $$, 'and food for people is checked again, as before');

-- Another import of the same page, with other ingredients.
insert into public.recipes (id, user_id, title, platform, original_url, ingredients, instructions)
values ('24300000-0000-4000-8000-0000000000b1', '24300000-0000-4000-8000-0000000000a1', 'Tuna bites', 'web', 'https://treats.example/3',
        '[{"name": "tuna in water", "quantity": 1, "unit": ""}]', '[{"step": 1, "text": "Bake."}]');
select is((select treat_for from public.recipes where id = '24300000-0000-4000-8000-0000000000b1'), array['cat'],
          'a copy of the same page takes the card''s label');

-- Shared: the copy a friend saves carries the label itself (recipeShareSnapshot.ts), also when there is no card.
select set_config('request.jwt.claims', '{"sub":"24300000-0000-4000-8000-0000000000a2","role":"authenticated"}', true);
insert into public.recipes (id, user_id, title, ingredients, instructions, treat_for)
values ('24300000-0000-4000-8000-0000000000b2', '24300000-0000-4000-8000-0000000000a2', 'From a friend',
        '[{"name": "oats", "quantity": 1, "unit": ""}]', '[{"step": 1, "text": "Bake."}]', array['dog', 'cat']);
select results_eq($$ select treat_for, diets, courses from public.recipes where id = '24300000-0000-4000-8000-0000000000b2' $$,
                  $$ values (array['dog', 'cat'], '{}'::text[], '{}'::text[]) $$, 'a shared treat is still a treat');
select throws_ok($$ update public.recipes set treat_for = '{}' where id = '24300000-0000-4000-8000-0000000000b2' $$, '23514', null,
                 'a recipe: never an empty list');
reset role;

-- With no card, from the courses check ------------------------------------------------------------
-- Found before the save, with diets that arrive after it.
select public.remember_recipe_labels('24300000-0000-4000-8000-0000000000a1', '[{"name": "zq liver"}]', p_treat_for => array['dog']);
select public.remember_recipe_labels('24300000-0000-4000-8000-0000000000a1', '[{"name": "zq liver"}]', p_diets => array['halal']);
insert into public.recipes (id, user_id, title, ingredients, instructions)
values ('24300000-0000-4000-8000-0000000000b3', '24300000-0000-4000-8000-0000000000a1', 'Liver bites', '[{"name": "zq liver", "quantity": 1, "unit": ""}]', '[{"step": 1, "text": "Bake."}]');
select results_eq($$ select treat_for, diets, courses from public.recipes where id = '24300000-0000-4000-8000-0000000000b3' $$,
                  $$ values (array['dog'], '{}'::text[], '{}'::text[]) $$, 'the save takes the waiting label, and no diet');

-- Found after the save, over diets that were already there.
insert into public.recipes (id, user_id, title, ingredients, instructions, diets)
values ('24300000-0000-4000-8000-0000000000b4', '24300000-0000-4000-8000-0000000000a1', 'Cod bites', '[{"name": "zq cod", "quantity": 1, "unit": ""}]', '[{"step": 1, "text": "Bake."}]', array['kosher']);
select is(public.remember_recipe_labels('24300000-0000-4000-8000-0000000000a1', '[{"name": "zq cod"}]', p_treat_for => array['cat']), 1,
          'a late answer labels the saved copy');
select results_eq($$ select treat_for, diets, courses from public.recipes where id = '24300000-0000-4000-8000-0000000000b4' $$,
                  $$ values (array['cat'], '{}'::text[], '{}'::text[]) $$, 'and clears its diets');

-- The functions running during the deploy don't know the new parameter.
select lives_ok($$ select public.remember_recipe_labels(p_user_id => '24300000-0000-4000-8000-0000000000a1',
                          p_ingredients => '[{"name": "zq rice"}]'::jsonb, p_courses => array['main']) $$, 'the old call still works');

-- The old backfill of cards from saved recipes ------------------------------------------------------
insert into public.recipes (user_id, title, platform, original_url, ingredients, instructions, treat_for)
select '24300000-0000-4000-8000-0000000000a1', title, 'web', url, '[{"name": "oats", "quantity": 1, "unit": ""}, {"name": "pumpkin", "quantity": 1, "unit": ""}]',
       '[{"step": 1, "text": "Mix."}, {"step": 2, "text": "Bake."}]', pets
from (values ('Backfilled treat', 'https://treats.example/backfill-treat', array['dog']),
             ('Backfilled food', 'https://treats.example/backfill-food', null)) as saved(title, url, pets);
select public.backfill_recipe_cards();
select is((select count(*)::int from public.recipe_cards where canonical_key = 'web:https://treats.example/backfill-treat'), 0,
          'the backfill makes no card from a treat');
select is((select count(*)::int from public.recipe_cards where canonical_key = 'web:https://treats.example/backfill-food'), 1,
          'and still makes one from food for people');

select * from finish();
rollback;
