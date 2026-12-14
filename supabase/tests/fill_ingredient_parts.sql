begin;

create extension if not exists pgtap with schema extensions;
select plan(20);

-- Part headings for recipes saved before they existed: the queue, and the write that keeps everything else.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000720',
        'authenticated', 'authenticated', 'parts@pinch.invalid', '', now(), '{}', '{}', now(), now());

-- Which recipes need parts (the same cases as needsParts in workOutParts_test.ts).

select ok(public.ingredients_need_parts('[{"name":"olive oil"},{"name":"egg"},{"name":"Olive oil (for frying)"}]'), 'the same ingredient twice');
select ok(public.ingredients_need_parts('[{"name":"שמן זית"},{"name":"שמן זית, לטיגון"}]'), 'in Hebrew too');
select ok(not public.ingredients_need_parts('[{"name":"olive oil"},{"name":"sesame oil"}]'), 'two oils are not a repeat');
select ok(not public.ingredients_need_parts('[{"name":"oil","part":"Dough"},{"name":"oil","part":"Sauce"}]'), 'not with headings');
select ok(not public.ingredients_need_parts('[{"name":""},{"name":""}]'), 'rows without a name are no repeat');
select ok(not public.ingredients_need_parts(null), 'no ingredients');

insert into public.recipes (id, user_id, title, ingredients, instructions, diets, courses)
values ('20000000-0000-4000-8000-000000000720', '10000000-0000-4000-8000-000000000720', 'Chicken',
        '[{"name":"oil","quantity":1,"unit":"tbsp"},{"name":"egg","quantity":2,"unit":""},{"name":"oil","quantity":3,"unit":"tbsp"}]',
        '[{"step":1,"text":"Fry"}]', '{kosher}', '{main}');
insert into public.recipe_cards (id, canonical_key, canonical_url, original_url, platform, title, ingredients, instructions, servings, extraction_status, diets, courses)
select '30000000-0000-4000-8000-000000000720', 'web:parts-test', 'https://example.com/parts', 'https://example.com/parts', 'web',
       title, ingredients, instructions, 2, 'full', diets, courses
from public.recipes where id = '20000000-0000-4000-8000-000000000720';
insert into public.recipe_translations (recipe_id, language_code, title, ingredients, instructions, translation_version)
values ('20000000-0000-4000-8000-000000000720', 'he', 'עוף',
        '[{"name":"שמן","quantity":1,"unit":"כף"},{"name":"ביצה","quantity":2,"unit":""},{"name":"שמן","quantity":3,"unit":"כפות"}]',
        '[{"step":1,"text":"לטגן"}]', 3),
       ('20000000-0000-4000-8000-000000000720', 'ru', 'Курица', '[{"name":"масло","quantity":1,"unit":""}]', '[]', 3);
insert into public.recipe_card_translations (card_id, language_code, title, ingredients, instructions, translation_version, created_at)
select '30000000-0000-4000-8000-000000000720', language_code, title, ingredients, instructions, 3, '2026-12-01'
from public.recipe_translations where recipe_id = '20000000-0000-4000-8000-000000000720';
insert into public.ingredient_parts_queue (source, row_id)
values ('recipe', '20000000-0000-4000-8000-000000000720'), ('card', '30000000-0000-4000-8000-000000000720'),
       ('card', '30000000-0000-4000-8000-000000000799');

select is((select array_agg(source) from public.ingredient_parts_queue_rows(10)), '{card,recipe}'::text[],
          'Hub cards come first, and a deleted one is skipped');

create function pg_temp.apply_parts(p_source text, p_id uuid, p_before jsonb default null) returns boolean language sql as $$
  select public.apply_ingredient_parts(p_source, p_id,
    coalesce(p_before, (select ingredients from public.recipes where id = '20000000-0000-4000-8000-000000000720')),
    '{0,2,1}', '{For the sauce,For the sauce,For the egg}', '{"he":["לרוטב","לרוטב","לביצה"]}');
$$;

select ok(not pg_temp.apply_parts('card', '30000000-0000-4000-8000-000000000720', '[]'), 'nothing is written when the ingredients changed meanwhile');
select is((select count(*)::int from public.ingredient_parts_queue where row_id = '30000000-0000-4000-8000-000000000720'), 1, 'and the row stays queued');
select throws_ok(
  $$ select public.apply_ingredient_parts('card', '30000000-0000-4000-8000-000000000720',
       (select ingredients from public.recipe_cards where id = '30000000-0000-4000-8000-000000000720'), '{0,0,1}', '{A,A,B}', '{}') $$,
  'P0001', null, 'an order that loses a row is refused');

select ok(pg_temp.apply_parts('card', '30000000-0000-4000-8000-000000000720'), 'the card gets its headings');
select ok(pg_temp.apply_parts('recipe', '20000000-0000-4000-8000-000000000720'), 'the recipe gets its headings');

select is(
  (select ingredients from public.recipes where id = '20000000-0000-4000-8000-000000000720'),
  '[{"name":"oil","quantity":1,"unit":"tbsp","part":"For the sauce"},{"name":"oil","quantity":3,"unit":"tbsp","part":"For the sauce"},{"name":"egg","quantity":2,"unit":"","part":"For the egg"}]'::jsonb,
  'each part together, nothing else changed');
select is(
  (select c.ingredients from public.recipe_cards c where id = '30000000-0000-4000-8000-000000000720'),
  (select ingredients from public.recipes where id = '20000000-0000-4000-8000-000000000720'),
  'the card too');
select is(
  (select diets::text || courses::text from public.recipes where id = '20000000-0000-4000-8000-000000000720'),
  '{kosher}{main}', 'the diets and courses stay');
select is(
  (select ingredients from public.recipe_translations where recipe_id = '20000000-0000-4000-8000-000000000720' and language_code = 'he'),
  '[{"name":"שמן","quantity":1,"unit":"כף","part":"לרוטב"},{"name":"שמן","quantity":3,"unit":"כפות","part":"לרוטב"},{"name":"ביצה","quantity":2,"unit":"","part":"לביצה"}]'::jsonb,
  'the translation has its own headings, in the same order');
select results_eq(
  $$ select language_code, title, ingredients, instructions, translation_version, created_at from public.recipe_card_translations
     where card_id = '30000000-0000-4000-8000-000000000720' order by 1 $$,
  $$ select language_code, title, ingredients, instructions, 3, '2026-12-01'::timestamptz from public.recipe_translations
     where recipe_id = '20000000-0000-4000-8000-000000000720' order by 1 $$,
  'the card keeps its translations, with the same headings; one with other rows stays as it was');
select is((select count(*)::int from public.ingredient_parts_queue where row_id::text like '%720'), 0, 'both are off the queue');

select public.ingredient_parts_failed('card', '30000000-0000-4000-8000-000000000799') from generate_series(1, 3);
select is((select count(*)::int from public.ingredient_parts_queue where row_id = '30000000-0000-4000-8000-000000000799'), 0, 'three failed tries and a row is off the queue');

select ok(
  not has_function_privilege('authenticated', 'public.apply_ingredient_parts(text, uuid, jsonb, int[], text[], jsonb)', 'execute')
  and not has_table_privilege('authenticated', 'public.ingredient_parts_queue', 'select'),
  'signed-in users can reach neither the write nor the queue');

select * from finish();
rollback;
