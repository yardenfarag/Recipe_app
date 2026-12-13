begin;

create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email, email_confirmed_at)
values
  ('43000000-0000-4000-8000-0000000000a1', 'hub-filters-a@example.com', now()),
  ('43000000-0000-4000-8000-0000000000a2', 'hub-filters-b@example.com', now());

-- A quick vegan card, a slow vegetarian one, a quick one with meat, and one with no time and no diet check.
insert into public.recipe_cards (
  id, canonical_key, canonical_url, original_url, platform, title,
  ingredients, instructions, servings, extraction_status, extraction_source, tags, save_count, estimated_time_minutes, diets
)
values
  ('43000000-0000-4000-8000-000000000001', 'web:https://example.com/q-1', 'https://example.com/q-1', 'https://example.com/q-1',
   'web', 'Filter Hummus', '[{"name": "chickpeas"}]', '[{"step": 1, "text": "Mix."}]', 2, 'full', 'web', '{}', 4, 10, array['vegan', 'vegetarian']),
  ('43000000-0000-4000-8000-000000000002', 'web:https://example.com/q-2', 'https://example.com/q-2', 'https://example.com/q-2',
   'web', 'Filter Lasagne', '[{"name": "cheese"}]', '[{"step": 1, "text": "Bake."}]', 2, 'full', 'web', '{}', 3, 90, array['vegetarian']),
  ('43000000-0000-4000-8000-000000000003', 'web:https://example.com/q-3', 'https://example.com/q-3', 'https://example.com/q-3',
   'web', 'Filter Steak', '[{"name": "steak"}]', '[{"step": 1, "text": "Fry."}]', 2, 'full', 'web', '{}', 2, 30, '{}'),
  ('43000000-0000-4000-8000-000000000004', 'web:https://example.com/q-4', 'https://example.com/q-4', 'https://example.com/q-4',
   'web', 'Filter Stew', '[{"name": "beans"}]', '[{"step": 1, "text": "Cook."}]', 2, 'full', 'web', '{}', 1, null, null);

insert into public.recipes (id, user_id, original_url, platform, title, ingredients, instructions, servings, extraction_source)
values
  ('43000000-0000-4000-8000-0000000000b1', '43000000-0000-4000-8000-0000000000a1', 'https://example.com/q-1', 'web', 'My hummus',
   '[{"name": "x", "quantity": 1, "unit": ""}]', '[{"step": 1, "text": "Cook."}]', 2, 'web'),
  ('43000000-0000-4000-8000-0000000000b2', '43000000-0000-4000-8000-0000000000a2', 'https://example.com/q-2', 'web', 'Their lasagne',
   '[{"name": "x", "quantity": 1, "unit": ""}]', '[{"step": 1, "text": "Cook."}]', 2, 'web');

create temp table filter_ids as
select '43000000-0000-4000-8000-00000000000' || n as id from generate_series(1, 4) n;
grant select on filter_ids to anon, authenticated;

set local role anon;

select is(
  array(select title from public.hub_cards_for_cook(p_search => 'Filter') where id::text in (select id from filter_ids)),
  array['Filter Hummus', 'Filter Lasagne', 'Filter Steak', 'Filter Stew'],
  'without the new filters the list is as before'
);

select is(
  array(select title from public.hub_cards_for_cook(p_search => 'Filter', p_max_minutes => 30) where id::text in (select id from filter_ids)),
  array['Filter Hummus', 'Filter Steak'],
  'quick: 30 minutes or less, and a card with no time is left out'
);

select is(
  array(select title from public.hub_cards_for_cook(p_search => 'Filter', p_fits_diets => array['vegetarian', 'vegan']) where id::text in (select id from filter_ids)),
  array['Filter Hummus', 'Filter Lasagne'],
  'vegetarian: only cards checked to fit, not the ones never checked'
);

select is(
  array(select title from public.hub_cards_for_cook(p_search => 'Filter', p_max_minutes => 30, p_fits_diets => array['vegetarian', 'vegan'])
        where id::text in (select id from filter_ids)),
  array['Filter Hummus'],
  'both filters together'
);

select is(public.hub_cards_count(p_search => 'Filter', p_max_minutes => 30), 2, 'the count follows the time filter');
select is(public.hub_cards_count(p_search => 'Filter', p_fits_diets => array['vegetarian', 'vegan']), 2, 'the count follows the diet filter');

select throws_ok(
  $$ select * from public.library_recipes_for_cards(array['43000000-0000-4000-8000-000000000001'::uuid]) $$,
  '42501',
  null,
  'a guest has no Library to look in'
);

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "43000000-0000-4000-8000-0000000000a1", "role": "authenticated"}';

select results_eq(
  $$ select card_id, recipe_id from public.library_recipes_for_cards(array(select id::uuid from filter_ids)) $$,
  $$ values ('43000000-0000-4000-8000-000000000001'::uuid, '43000000-0000-4000-8000-0000000000b1'::uuid) $$,
  'finds the caller''s own saved recipe, and nobody else''s'
);

select is(
  (select recipe_id from public.library_recipes_for_cards(array['43000000-0000-4000-8000-000000000001'::uuid])),
  public.library_recipe_for_card('43000000-0000-4000-8000-000000000001'),
  'agrees with the one-card version'
);

select * from finish();
rollback;
