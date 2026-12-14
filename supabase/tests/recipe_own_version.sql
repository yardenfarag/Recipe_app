-- "Your version": the mark follows what happens to the recipe's text, whichever build wrote it.
begin;

create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000d01',
   'authenticated', 'authenticated', 'own-version@pinch.invalid', '', now(), '{}', '{}', now(), now());

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000d01"}';

create function pg_temp.mark() returns boolean language sql as
  $$ select own_version from public.recipes where id = '20000000-0000-4000-8000-000000000d01' $$;

insert into public.recipes (id, user_id, title, platform, ingredients, instructions)
values ('20000000-0000-4000-8000-000000000d01', '10000000-0000-4000-8000-000000000d01', 'Pasta', 'web',
        '[{"name":"cream","quantity":1,"unit":"cup"}]', '[{"step":1,"text":"Boil"}]');
select is(pg_temp.mark(), false, 'a recipe as saved has no mark');

update public.recipes set title = 'My pasta', servings = 2, is_favorite = true where id = '20000000-0000-4000-8000-000000000d01';
select is(pg_temp.mark(), false, 'a new name or serving count is not another version');

update public.recipes set ingredients = '[{"name":"cream","quantity":1.0,"unit":"cup","metric":{"quantity":240,"unit":"ml"}}]'
where id = '20000000-0000-4000-8000-000000000d01';
select is(pg_temp.mark(), false, 'nor are grams filled in later');

update public.recipes set
  kitchen_original = jsonb_build_object('title', title, 'servings', 2, 'ingredients', ingredients, 'instructions', instructions),
  kitchen_adapted_summary = 'Dairy-free',
  ingredients = '[{"name":"coconut milk","quantity":1,"unit":"cup"}]'
where id = '20000000-0000-4000-8000-000000000d01';
select is(pg_temp.mark(), true, 'adapting it to the kitchen marks it');

update public.recipes set
  ingredients = kitchen_original -> 'ingredients', instructions = kitchen_original -> 'instructions',
  kitchen_original = null, kitchen_adapted_summary = null
where id = '20000000-0000-4000-8000-000000000d01';
select is(pg_temp.mark(), false, 'going back to the original clears it');

update public.recipes set instructions = '[{"step":1,"text":"Boil gently"}]' where id = '20000000-0000-4000-8000-000000000d01';
select is(pg_temp.mark(), true, 'changing a step marks it');

update public.recipes set is_favorite = false where id = '20000000-0000-4000-8000-000000000d01';
select is(pg_temp.mark(), true, 'and it stays marked');

update public.recipes set instructions = '[{"step":1,"text":"Boil"}]' where id = '20000000-0000-4000-8000-000000000d01';
update public.recipes set own_version = false where id = '20000000-0000-4000-8000-000000000d01';
select is(pg_temp.mark(), false, 'undoing a remix can clear it');

insert into public.recipes (id, user_id, title, platform, ingredients, instructions, extraction_source)
values ('20000000-0000-4000-8000-000000000d02', '10000000-0000-4000-8000-000000000d01', 'Mine', 'unknown',
        '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Fry"}]', 'manual');
update public.recipes set ingredients = '[{"name":"egg","quantity":2,"unit":""}]' where id = '20000000-0000-4000-8000-000000000d02';
select is((select own_version from public.recipes where id = '20000000-0000-4000-8000-000000000d02'), false,
  'a recipe the cook wrote is never another version of itself');

insert into public.recipes (id, user_id, title, platform, ingredients, instructions, extraction_status)
values ('20000000-0000-4000-8000-000000000d03', '10000000-0000-4000-8000-000000000d01', 'Half', 'web',
        '[{"name":"egg","quantity":1,"unit":""}]', '[]', 'partial');
update public.recipes set instructions = '[{"step":1,"text":"Fry"}]', extraction_status = 'full'
where id = '20000000-0000-4000-8000-000000000d03';
select is((select own_version from public.recipes where id = '20000000-0000-4000-8000-000000000d03'), false,
  'filling in a half recipe is not a change to it');

insert into public.recipes (id, user_id, title, platform, ingredients, instructions, kitchen_adapted_summary)
values ('20000000-0000-4000-8000-000000000d04', '10000000-0000-4000-8000-000000000d01', 'Adapted on the way in', 'web',
        '[{"name":"tofu","quantity":1,"unit":""}]', '[{"step":1,"text":"Fry"}]', 'Vegan');
select is((select own_version from public.recipes where id = '20000000-0000-4000-8000-000000000d04'), true,
  'a recipe adapted before it was saved is marked');

insert into public.recipes (id, user_id, title, platform, ingredients, instructions, own_version)
values ('20000000-0000-4000-8000-000000000d05', '10000000-0000-4000-8000-000000000d01', 'From a guest', 'web',
        '[{"name":"tofu","quantity":1,"unit":""}]', '[{"step":1,"text":"Fry"}]', true);
select is((select own_version from public.recipes where id = '20000000-0000-4000-8000-000000000d05'), true,
  'a moved recipe keeps its mark');

-- The fill-ingredient-parts job puts recipes saved before headings under them, and moves their rows.
insert into public.recipes (id, user_id, title, platform, ingredients, instructions)
values ('20000000-0000-4000-8000-000000000d06', '10000000-0000-4000-8000-000000000d01', 'Pie', 'web',
        '[{"name":"butter","quantity":100,"unit":"g"},{"name":"apples","quantity":4,"unit":""},{"name":"butter","quantity":20,"unit":"g"},{"name":"flour","quantity":200,"unit":"g"}]',
        '[{"step":1,"text":"Bake"}]');
reset role;
set local role service_role;
select ok(
  public.apply_ingredient_parts('recipe', '20000000-0000-4000-8000-000000000d06',
    (select ingredients from public.recipes where id = '20000000-0000-4000-8000-000000000d06'),
    array[0, 3, 1, 2], array['For the crust', 'For the crust', 'For the filling', 'For the filling'], '{}'),
  'an old recipe gets its headings'
);
select is((select own_version from public.recipes where id = '20000000-0000-4000-8000-000000000d06'), false,
  'headings and a new order are not another version');

reset role;
select ok(not has_function_privilege('anon', 'public.recipe_words(jsonb, jsonb)', 'execute'), 'visitors cannot call recipe_words');

select * from finish();
rollback;
