-- How many pieces a recipe makes: taken from the card on save, and kept in step with a remix.
begin;

create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000e01',
   'authenticated', 'authenticated', 'pieces@pinch.invalid', '', now(), '{}', '{}', now(), now());

insert into public.recipe_cards (title, platform, original_url, canonical_url, canonical_key, ingredients, instructions, servings, extraction_status, pieces)
values ('Nuggets', 'web', 'https://pieces.test/n', 'https://pieces.test/n', public.recipe_card_canonical_key('web', 'https://pieces.test/n'),
        '[{"name":"chicken","quantity":500,"unit":"g"}]', '[{"step":1,"text":"Shape and fry"}]', 4, 'full',
        '{"min":20,"max":25,"names":{"en":"nuggets"}}');

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000e01"}';

create function pg_temp.pieces() returns jsonb language sql as
  $$ select pieces from public.recipes where id = '20000000-0000-4000-8000-000000000e01' $$;

insert into public.recipes (id, user_id, title, platform, original_url, ingredients, instructions, servings)
values ('20000000-0000-4000-8000-000000000e01', '10000000-0000-4000-8000-000000000e01', 'Nuggets', 'web', 'https://pieces.test/n',
        '[{"name":"chicken","quantity":500,"unit":"g"}]', '[{"step":1,"text":"Shape and fry"}]', 4);
select is(pg_temp.pieces() ->> 'max', '25', 'saved by an app that does not know pieces, it takes the card''s');

update public.recipes set servings = 5 where id = '20000000-0000-4000-8000-000000000e01';
select is(pg_temp.pieces() ->> 'min', '20', 'servings corrected by hand: the batch is the same');
update public.recipes set servings = 4 where id = '20000000-0000-4000-8000-000000000e01';

update public.recipes set servings = 8, ingredients = '[{"name":"chicken","quantity":1000,"unit":"g"}]'
where id = '20000000-0000-4000-8000-000000000e01';
select is(pg_temp.pieces() ->> 'min', '40', 'a remix for twice as many makes twice the pieces');
select is(pg_temp.pieces() -> 'names' ->> 'en', 'nuggets', 'with the same name');

update public.recipes set ingredients = '[{"name":"turkey","quantity":1000,"unit":"g"}]'
where id = '20000000-0000-4000-8000-000000000e01';
select is(pg_temp.pieces() ->> 'min', '40', 'a swap leaves them');

select lives_ok($$ update public.recipes set pieces = '{}' where id = '20000000-0000-4000-8000-000000000e01' $$, 'nothing said is {}');
select throws_ok($$ update public.recipes set pieces = '[20]' where id = '20000000-0000-4000-8000-000000000e01' $$, '23514', null, 'not a list');
select throws_ok($$ update public.recipes set pieces = '{"min":25,"max":20,"names":{}}' where id = '20000000-0000-4000-8000-000000000e01' $$, '23514', null, 'not a range turned around');
select throws_ok($$ update public.recipes set pieces = '{"min":20}' where id = '20000000-0000-4000-8000-000000000e01' $$, '23514', null, 'not a half-filled one');

select * from finish();
rollback;
