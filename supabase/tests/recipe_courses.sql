begin;

create extension if not exists pgtap with schema extensions;
select plan(16);

-- PIN-224 (migration 20261213120000_recipe_courses): a Library recipe's courses come and go like its diets
-- (recipe_diets.sql), but each label on its own: they come from two model calls.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000c0001',
        'authenticated', 'authenticated', 'courses-a@pinch.invalid', '', now(), '{}', '{}', now(), now());
insert into public.profiles (id, email) values ('10000000-0000-4000-8000-0000000c0001', 'courses-a@pinch.invalid')
on conflict (id) do nothing;

-- Cleared when the ingredients change -----------------------------------------------
insert into public.recipes (id, user_id, title, ingredients, instructions, diets, courses)
values ('20000000-0000-4000-8000-0000000c0001', '10000000-0000-4000-8000-0000000c0001', 'Tomato soup',
        '[{"name":"tomatoes","quantity":1,"unit":"kg"}]', '[{"step":1,"text":"Simmer"}]', array['vegan'], array['starter', 'main']);

update public.recipes set ingredients = '[{"name":"Tomatoes","quantity":900,"unit":"g"}]'
where id = '20000000-0000-4000-8000-0000000c0001';
select is((select courses from public.recipes where id = '20000000-0000-4000-8000-0000000c0001'),
          array['starter', 'main'], 'new amounts of the same ingredients keep the courses');

update public.recipes set ingredients = '[{"name":"tomatoes","quantity":1,"unit":"kg"},{"name":"beef","quantity":500,"unit":"g"}]'
where id = '20000000-0000-4000-8000-0000000c0001';
select is((select courses from public.recipes where id = '20000000-0000-4000-8000-0000000c0001'),
          null::text[], 'new ingredients clear the courses');
select is((select diets from public.recipes where id = '20000000-0000-4000-8000-0000000c0001'),
          null::text[], 'and still the diets');

-- A write that brings its own courses with the new ingredients keeps them.
update public.recipes set ingredients = '[{"name":"tomatoes","quantity":1,"unit":""}]', courses = array['side']
where id = '20000000-0000-4000-8000-0000000c0001';
select is((select courses from public.recipes where id = '20000000-0000-4000-8000-0000000c0001'),
          array['side'], 'courses written with the new ingredients are kept');

-- Only known courses ------------------------------------------------------------------
select throws_ok(
  $$ update public.recipes set courses = array['brunch'] where id = '20000000-0000-4000-8000-0000000c0001' $$,
  '23514', null, 'an unknown course is refused'
);
select lives_ok(
  $$ update public.recipes set courses = '{}' where id = '20000000-0000-4000-8000-0000000c0001' $$,
  'an empty list (no course fits) is an answer'
);

-- Labelled when saved -------------------------------------------------------------------
-- 1. Both answers arrive first, one after the other; the save takes both.
select is(public.remember_recipe_labels('10000000-0000-4000-8000-0000000c0001', '[{"name":"rice","quantity":1,"unit":""},{"name":"egg","quantity":1,"unit":""}]',
          p_courses => array['main']), 0, 'the courses wait for the save');
select is(public.remember_recipe_labels('10000000-0000-4000-8000-0000000c0001', '[{"name":"rice","quantity":1,"unit":""},{"name":"egg","quantity":1,"unit":""}]',
          p_diets => array['vegetarian']), 0, 'the diets join them');
insert into public.recipes (id, user_id, title, ingredients, instructions)
values ('20000000-0000-4000-8000-0000000c0002', '10000000-0000-4000-8000-0000000c0001', 'Fried rice',
        '[{"name":"Rice","quantity":1,"unit":""},{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Fry"}]');
select results_eq(
  $$ select diets, courses from public.recipes where id = '20000000-0000-4000-8000-0000000c0002' $$,
  $$ values (array['vegetarian'], array['main']) $$, 'the save takes both answers'
);

-- 2. The save falls between the two: the late one labels the copy, and leaves the other alone.
select public.remember_recipe_labels('10000000-0000-4000-8000-0000000c0001', '[{"name":"cod","quantity":1,"unit":""}]', p_diets => array['kosher']);
insert into public.recipes (id, user_id, title, ingredients, instructions)
values ('20000000-0000-4000-8000-0000000c0003', '10000000-0000-4000-8000-0000000c0001', 'Cod', '[{"name":"cod","quantity":1,"unit":""}]', '[{"step":1,"text":"Bake"}]');
select is((select courses from public.recipes where id = '20000000-0000-4000-8000-0000000c0003'), null::text[],
          'saved before the courses were found');
select is(public.remember_recipe_labels('10000000-0000-4000-8000-0000000c0001', '[{"name":"cod","quantity":1,"unit":""}]', p_courses => array['main']),
          1, 'the late courses label the saved copy');
select results_eq(
  $$ select diets, courses from public.recipes where id = '20000000-0000-4000-8000-0000000c0003' $$,
  $$ values (array['kosher'], array['main']) $$, 'and the diets stay'
);

-- 3. A recipe from a Hub card takes the card's courses, next to diets that were waiting.
insert into public.recipe_cards (canonical_key, canonical_url, original_url, platform, title, ingredients, diets, courses)
values (public.recipe_card_canonical_key('web', 'https://e2e-courses.example/dal'), 'https://e2e-courses.example/dal',
        'https://e2e-courses.example/dal', 'web', 'Dal', '[{"name":"red lentils","quantity":1,"unit":""}]', array['vegan'], array['main', 'side']);
select public.remember_recipe_labels('10000000-0000-4000-8000-0000000c0001', '[{"name":"red lentils","quantity":1,"unit":""}]', p_diets => array['halal']);
insert into public.recipes (id, user_id, title, ingredients, instructions, platform, original_url)
values ('20000000-0000-4000-8000-0000000c0004', '10000000-0000-4000-8000-0000000c0001', 'Dal',
        '[{"name":"red lentils","quantity":1,"unit":""}]', '[{"step":1,"text":"Cook"}]', 'web', 'https://e2e-courses.example/dal');
select results_eq(
  $$ select diets, courses from public.recipes where id = '20000000-0000-4000-8000-0000000c0004' $$,
  $$ values (array['halal'], array['main', 'side']) $$, 'each label comes from where it is known'
);

-- 4. Waiting diets survive when there is no card for the link.
select public.remember_recipe_labels('10000000-0000-4000-8000-0000000c0001', '[{"name":"leeks","quantity":1,"unit":""}]', p_diets => array['vegan']);
insert into public.recipes (id, user_id, title, ingredients, instructions, platform, original_url)
values ('20000000-0000-4000-8000-0000000c0005', '10000000-0000-4000-8000-0000000c0001', 'Leeks',
        '[{"name":"leeks","quantity":1,"unit":""}]', '[{"step":1,"text":"Cook"}]', 'web', 'https://e2e-courses.example/no-card');
select is((select diets from public.recipes where id = '20000000-0000-4000-8000-0000000c0005'), array['vegan'],
          'a link without a card keeps the waiting answer');

select is(public.remember_recipe_labels('10000000-0000-4000-8000-0000000c0001', '[{"name":"leeks","quantity":1,"unit":""}]'), 0,
          'nothing to remember: nothing happens');
select ok(
  not has_function_privilege('authenticated', 'public.remember_recipe_labels(uuid, jsonb, text[], text[], text[])', 'execute')
  and not has_function_privilege('anon', 'public.remember_recipe_labels(uuid, jsonb, text[], text[], text[])', 'execute'),
  'only the server labels recipes'
);

select * from finish();
rollback;
