-- Pinch's guesses at missing amounts (ADR 047): who gets them, and that nothing else on the recipe moves.
begin;

create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000f01',
   'authenticated', 'authenticated', 'guesses@pinch.invalid', '', now(), '{}', '{}', now(), now());

select ok(public.recipe_has_blank_amounts('[{"name":"milk","quantity":0,"unit":""}]'), 'no amount is blank');
select ok(public.recipe_has_blank_amounts('[{"name":"milk","unit":"splash"}]'), 'so is a missing quantity');
select ok(not public.recipe_has_blank_amounts('[{"name":"salt","quantity":0,"unit":"To taste"},{"name":"מלח","quantity":0,"unit":"לפי הטעם"}]'), '"to taste" is an answer');
select ok(not public.recipe_has_blank_amounts('[{"name":"milk","quantity":0,"unit":"","metric":{"quantity":60,"unit":"ml"}}]'), 'an amount in grams or ml counts');
select ok(not public.recipe_has_blank_amounts('[{"name":"milk","quantity":0,"unit":"","guess":{}}]'), 'a guess fills it');
select ok(not public.recipe_has_blank_amounts('null'), 'no ingredients at all');

insert into public.recipes (id, user_id, title, platform, original_url, ingredients, instructions, servings, extraction_status, extraction_source, treat_for)
values
  ('20000000-0000-4000-8000-000000000f01', '10000000-0000-4000-8000-000000000f01', 'Cocoa', 'youtube', 'https://guess.test/1',
   '[{"name":"milk","quantity":0,"unit":""},{"name":"sugar","quantity":1,"unit":"tbsp"}]', '[{"step":1,"text":"Heat"}]', 2, 'full', 'video', null),
  ('20000000-0000-4000-8000-000000000f02', '10000000-0000-4000-8000-000000000f01', 'Mine', 'unknown', null,
   '[{"name":"milk","quantity":0,"unit":""}]', '[{"step":1,"text":"Heat"}]', 2, 'full', 'manual', null),
  ('20000000-0000-4000-8000-000000000f03', '10000000-0000-4000-8000-000000000f01', 'Dog biscuits', 'web', 'https://guess.test/3',
   '[{"name":"oats","quantity":0,"unit":""}]', '[{"step":1,"text":"Bake"}]', 2, 'full', 'web', '{dog}');

create temp table before on commit drop as select * from public.recipes where id = '20000000-0000-4000-8000-000000000f01';
create temp table due on commit drop as
  select * from public.recipes_with_blank_amounts('recipes', 100) where id::text like '20000000-0000-4000-8000-000000000f0%';

select results_eq($$ select title from due $$, $$ values ('Cocoa') $$, 'due: the import, not the cook''s own recipe and not a pet treat');

create function pg_temp.save(version text, guesses jsonb) returns boolean language sql as
  $$ select public.save_amount_guesses('recipes', '20000000-0000-4000-8000-000000000f01', version, guesses) $$;
create function pg_temp.cocoa() returns public.recipes language sql as
  $$ select * from public.recipes where id = '20000000-0000-4000-8000-000000000f01' $$;

select ok(not pg_temp.save('another version', '{"0":{"metric":{"quantity":180,"unit":"ml"}}}'), 'a recipe that changed meanwhile is left alone');
select is((pg_temp.cocoa()).ingredients, (select ingredients from before), 'with its ingredients as they were');

select ok(pg_temp.save((select version from due), '{"0":{"metric":{"quantity":180,"unit":"ml"},"spoons":{"quantity":0.75,"unit":"cup"}}}'), 'the guess is saved');
select is((pg_temp.cocoa()).ingredients #>> '{0,guess,metric,quantity}', '180', 'on its row');
select is((pg_temp.cocoa()).ingredients #>> '{0,quantity}', '0', 'and the source''s amount stays blank');
select is((pg_temp.cocoa()).ingredients -> 1, '{"name":"sugar","quantity":1,"unit":"tbsp"}'::jsonb, 'other rows are untouched');
select is(
  to_jsonb(pg_temp.cocoa()) - '{ingredients,amounts_tried_at,amounts_tries,updated_at}'::text[],
  (select to_jsonb(before) - '{ingredients,amounts_tried_at,amounts_tries,updated_at}'::text[] from before),
  'and so is everything else: not the cook''s own version, same labels');
select is_empty($$ select 1 from public.recipes_with_blank_amounts('recipes', 100) where id = '20000000-0000-4000-8000-000000000f01' $$, 'no longer due');

-- A row that keeps a blank: an hour later it is due again, until the third try.
create function pg_temp.biscuit(tries integer, ago interval) returns bigint language plpgsql as $$
begin
  update public.recipes set amounts_tries = tries, amounts_tried_at = now() - ago where id = '20000000-0000-4000-8000-000000000f04';
  return (select count(*) from public.recipes_with_blank_amounts('recipes', 100) where id = '20000000-0000-4000-8000-000000000f04');
end $$;
insert into public.recipes (id, user_id, title, platform, original_url, ingredients, instructions, servings, extraction_status, extraction_source)
values ('20000000-0000-4000-8000-000000000f04', '10000000-0000-4000-8000-000000000f01', 'Biscuits', 'web', 'https://guess.test/4',
  '[{"name":"flour","quantity":0,"unit":""}]', '[{"step":1,"text":"Bake"}]', 2, 'full', 'web');
select is(pg_temp.biscuit(1, '10 minutes'), 0::bigint, 'not right after a try');
select is(pg_temp.biscuit(1, '2 hours'), 1::bigint, 'an hour later');
select is(pg_temp.biscuit(3, '2 hours'), 0::bigint, 'not after three tries');
select is((pg_temp.cocoa()).amounts_tries, 1::smallint, 'a save counts as a try');

-- As the cook, whose save runs the trigger.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000f01"}';
select throws_ok($$ select public.save_amount_guesses('recipes', '20000000-0000-4000-8000-000000000f01', 'x', '{}') $$, '42501', null, 'the app cannot write guesses this way');
select throws_ok($$ select * from public.recipes_with_blank_amounts('recipes', 1) $$, '42501', null, 'or read other cooks'' recipes');
select lives_ok($$ update public.recipes set title = 'Cocoa 2' where id = '20000000-0000-4000-8000-000000000f01' $$, 'the cook can still save');
select isnt((pg_temp.cocoa()).amounts_tried_at, null, 'a new title asks for nothing');
update public.recipes set ingredients = ingredients || '[{"name":"cream","quantity":0,"unit":""}]' where id = '20000000-0000-4000-8000-000000000f01';
select is((pg_temp.cocoa()).amounts_tried_at, null, 'a new blank ingredient makes it due again');
select is((pg_temp.cocoa()).amounts_tries, 0::smallint, 'with its tries counted afresh');

reset role;
select throws_ok($$ select public.save_amount_guesses('profiles', gen_random_uuid(), 'x', '{}') $$, 'P0001', 'unknown_table', 'recipes and cards only');

select * from finish();
rollback;
