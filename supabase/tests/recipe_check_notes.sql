begin;

create extension if not exists pgtap with schema extensions;
select plan(19);

-- PIN-231 (migration 20261215080000_recipe_check_notes): notes on a recipe reach the cook's copy whether the check
-- finishes before or after the save, belong to the exact words checked, and go when those change.

create function pg_temp.check_note(p_message text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('kind', 'missing_heat', 'message', p_message, 'translations', '{}'::jsonb));
$$;
create function pg_temp.check_rows(p_name text, p_quantity numeric) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('name', p_name, 'quantity', p_quantity, 'unit', 'g'),
    jsonb_build_object('name', 'salt', 'quantity', 1, 'unit', 'tsp'));
$$;
create function pg_temp.check_step(p_text text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('step', 1, 'text', p_text));
$$;
create function pg_temp.notes_of(p_id uuid) returns jsonb language sql as $$
  select check_notes from public.recipes where id = p_id;
$$;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000d0001',
        'authenticated', 'authenticated', 'check-a@pinch.invalid', '', now(), '{}', '{}', now(), now());
insert into public.profiles (id, email) values ('10000000-0000-4000-8000-0000000d0001', 'check-a@pinch.invalid')
on conflict (id) do nothing;

-- 1. The check finishes first: the save takes its notes.
select is(public.remember_recipe_check(pg_temp.check_rows('chicken', 500), pg_temp.check_step('Roast it.'), pg_temp.check_note('How hot?'),
          p_user_id => '10000000-0000-4000-8000-0000000d0001'), 0, 'nothing saved yet: the notes wait');
insert into public.recipes (id, user_id, title, ingredients, instructions)
values ('20000000-0000-4000-8000-0000000d0001', '10000000-0000-4000-8000-0000000d0001', 'Roast chicken',
        pg_temp.check_rows('chicken', 500), pg_temp.check_step('Roast it.'));
select is(pg_temp.notes_of('20000000-0000-4000-8000-0000000d0001'), pg_temp.check_note('How hot?'), 'the save takes the waiting notes');

-- The same ingredients in other words are another recipe.
insert into public.recipes (id, user_id, title, ingredients, instructions)
values ('20000000-0000-4000-8000-0000000d0002', '10000000-0000-4000-8000-0000000d0001', 'Roast chicken again',
        pg_temp.check_rows('chicken', 900), pg_temp.check_step('Roast it.'));
select is(pg_temp.notes_of('20000000-0000-4000-8000-0000000d0002'), null::jsonb, 'another amount: the waiting notes are not about it');

-- 2. The save comes first: the late notes find the copy.
insert into public.recipes (id, user_id, title, ingredients, instructions)
values ('20000000-0000-4000-8000-0000000d0003', '10000000-0000-4000-8000-0000000d0001', 'Cod',
        pg_temp.check_rows('cod', 300), pg_temp.check_step('Bake it.'));
select is(public.remember_recipe_check(pg_temp.check_rows('cod', 300), pg_temp.check_step('Bake it.'), pg_temp.check_note('Cod?'),
          p_user_id => '10000000-0000-4000-8000-0000000d0001'), 1, 'late notes go on the saved copy');
select is(pg_temp.notes_of('20000000-0000-4000-8000-0000000d0003'), pg_temp.check_note('Cod?'), 'and are there');

-- 3. The app saved the notes with the recipe (they came with the import's answer).
insert into public.recipes (id, user_id, title, ingredients, instructions, check_notes)
values ('20000000-0000-4000-8000-0000000d0004', '10000000-0000-4000-8000-0000000d0001', 'Hake',
        pg_temp.check_rows('hake', 300), pg_temp.check_step('Bake it.'), pg_temp.check_note('Hake?'));
select is(pg_temp.notes_of('20000000-0000-4000-8000-0000000d0004'), pg_temp.check_note('Hake?'), 'notes saved with the recipe stay');

-- Adapted to the kitchen before the save: the notes were about the recipe before that.
insert into public.recipes (id, user_id, title, ingredients, instructions, check_notes, kitchen_original)
values ('20000000-0000-4000-8000-0000000d0005', '10000000-0000-4000-8000-0000000d0001', 'Tofu',
        pg_temp.check_rows('tofu', 300), pg_temp.check_step('Bake it.'), pg_temp.check_note('Hake?'),
        jsonb_build_object('title', 'Hake', 'ingredients', pg_temp.check_rows('hake', 300), 'instructions', pg_temp.check_step('Bake it.')));
select is(pg_temp.notes_of('20000000-0000-4000-8000-0000000d0005'), null::jsonb, 'an adapted recipe starts without notes');

-- 4. Dismissed by the cook, as the cook.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000d0001","role":"authenticated"}', true);
update public.recipes set check_notes = '[]' where id = '20000000-0000-4000-8000-0000000d0003';
select is(pg_temp.notes_of('20000000-0000-4000-8000-0000000d0003'), '[]'::jsonb, 'the cook dismisses the notes');

-- 5. Cleared by a change to the words, also as the cook.
update public.recipes
set ingredients = jsonb_set(ingredients, '{0,metric}', '{"quantity":500,"unit":"g"}')
where id = '20000000-0000-4000-8000-0000000d0001';
select is(pg_temp.notes_of('20000000-0000-4000-8000-0000000d0001'), pg_temp.check_note('How hot?'), 'amounts worked out in the background keep the notes');
update public.recipes set title = 'Sunday chicken' where id = '20000000-0000-4000-8000-0000000d0001';
select is(pg_temp.notes_of('20000000-0000-4000-8000-0000000d0001'), pg_temp.check_note('How hot?'), 'so does a new name');
update public.recipes set instructions = pg_temp.check_step('Roast it at 200°C.') where id = '20000000-0000-4000-8000-0000000d0001';
select is(pg_temp.notes_of('20000000-0000-4000-8000-0000000d0001'), null::jsonb, 'an edited step clears them');
reset role;

-- A late answer never brings dismissed notes back.
select is(public.remember_recipe_check(pg_temp.check_rows('cod', 300), pg_temp.check_step('Bake it.'), pg_temp.check_note('Cod?'),
          p_user_id => '10000000-0000-4000-8000-0000000d0001'), 0, 'dismissed notes stay dismissed');

-- 6. On a Hub card, and from there to a recipe saved from it.
insert into public.recipe_cards (id, canonical_key, canonical_url, original_url, platform, title, ingredients, instructions)
values ('30000000-0000-4000-8000-0000000d0001', public.recipe_card_canonical_key('web', 'https://e2e-check.example/pie'),
        'https://e2e-check.example/pie', 'https://e2e-check.example/pie', 'web', 'Pie',
        pg_temp.check_rows('apples', 800), pg_temp.check_step('Bake the pie.'));
select public.remember_recipe_check(pg_temp.check_rows('apples', 700), pg_temp.check_step('Bake the pie.'), pg_temp.check_note('Pie?'),
       p_card_id => '30000000-0000-4000-8000-0000000d0001');
select is((select check_notes from public.recipe_cards where id = '30000000-0000-4000-8000-0000000d0001'), null::jsonb,
          'a card with other words keeps its own answer');
select public.remember_recipe_check(pg_temp.check_rows('apples', 800), pg_temp.check_step('Bake the pie.'), pg_temp.check_note('Pie?'),
       p_card_id => '30000000-0000-4000-8000-0000000d0001');
select is((select check_notes from public.recipe_cards where id = '30000000-0000-4000-8000-0000000d0001'), pg_temp.check_note('Pie?'),
          'the card gets its notes');
insert into public.recipes (id, user_id, title, ingredients, instructions, platform, original_url)
values ('20000000-0000-4000-8000-0000000d0006', '10000000-0000-4000-8000-0000000d0001', 'Pie',
        pg_temp.check_rows('apples', 800), pg_temp.check_step('Bake the pie.'), 'web', 'https://e2e-check.example/pie');
select is(pg_temp.notes_of('20000000-0000-4000-8000-0000000d0006'), pg_temp.check_note('Pie?'), 'a recipe saved from the card takes them');
update public.recipe_cards set instructions = pg_temp.check_step('Bake the pie at 180°C.') where id = '30000000-0000-4000-8000-0000000d0001';
select is((select check_notes from public.recipe_cards where id = '30000000-0000-4000-8000-0000000d0001'), null::jsonb,
          'a card read again loses them');

-- 7. Shape and access.
select throws_ok($$ update public.recipes set check_notes = '{"kind":"x"}' where id = '20000000-0000-4000-8000-0000000d0006' $$,
                 '23514', null, 'notes are a list');
select throws_ok($$ update public.recipes set check_notes = '[1,2,3,4]' where id = '20000000-0000-4000-8000-0000000d0006' $$,
                 '23514', null, 'of three at most');
select ok(
  not has_function_privilege('authenticated', 'public.remember_recipe_check(jsonb, jsonb, jsonb, uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.remember_recipe_check(jsonb, jsonb, jsonb, uuid, uuid)', 'execute'),
  'only the server adds notes'
);

select * from finish();
rollback;
