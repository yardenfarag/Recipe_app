begin;

create extension if not exists pgtap with schema extensions;
select plan(12);

-- PIN-118: a cook searches their own Library by meaning.

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, '', now(), '{}', '{}', now(), now()
from (values ('10000000-0000-4000-8000-000000001181'::uuid, 'search-a@pinch.invalid'),
             ('10000000-0000-4000-8000-000000001182'::uuid, 'search-b@pinch.invalid')) u(id, email);

insert into public.recipes (id, user_id, title, ingredients, instructions, servings)
select id::uuid, owner::uuid, title, '[{"name":"rice","quantity":1,"unit":"cup"}]', '[{"step":1,"text":"Cook"}]', 2
from (values
  ('20000000-0000-4000-8000-000000001181', '10000000-0000-4000-8000-000000001181', 'Same'),
  ('20000000-0000-4000-8000-000000001182', '10000000-0000-4000-8000-000000001181', 'Near'),
  ('20000000-0000-4000-8000-000000001183', '10000000-0000-4000-8000-000000001181', 'Far'),
  ('20000000-0000-4000-8000-000000001184', '10000000-0000-4000-8000-000000001181', 'Other model'),
  ('20000000-0000-4000-8000-000000001185', '10000000-0000-4000-8000-000000001182', 'Another cook''s')
) r(id, owner, title);

insert into public.recipe_embeddings (recipe_id, model, user_id, embedding, text_key)
select id::uuid, model, owner::uuid, embedding::extensions.vector, 'x'
from (values
  ('20000000-0000-4000-8000-000000001181', 'm1', '10000000-0000-4000-8000-000000001181', '[1,0]'),
  ('20000000-0000-4000-8000-000000001182', 'm1', '10000000-0000-4000-8000-000000001181', '[1,1]'),
  ('20000000-0000-4000-8000-000000001183', 'm1', '10000000-0000-4000-8000-000000001181', '[0,1]'),
  -- Another length: comparing it with the others would fail, so the model has to be checked first.
  ('20000000-0000-4000-8000-000000001184', 'm2', '10000000-0000-4000-8000-000000001181', '[1,0,0]'),
  ('20000000-0000-4000-8000-000000001185', 'm1', '10000000-0000-4000-8000-000000001182', '[1,0]')
) e(id, model, owner, embedding);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000001181"}';

select results_eq(
  $$ select right(recipe_id::text, 4), round(score::numeric, 2) from public.search_recipes('[1,0]', 'm1', 0.3, 50) $$,
  $$ values ('1181', 1.00), ('1182', 0.71) $$,
  'the cook''s near recipes, best first, without the far one, another model''s or another cook''s');
select is((select count(*) from public.search_recipes('[1,0]', 'm1', -1, 50)), 3::bigint, 'a lower floor lets the far one in');
select is((select count(*) from public.search_recipes('[1,0]', 'm1', -1, 2)), 2::bigint, 'the limit holds');
select is((select count(*) from public.search_recipes('[1,0]', 'm1', -1, 0)), 1::bigint, 'and is never less than one');
select is((select count(*) from public.search_recipes('[1,0,0]', 'm2', 0.3, 50)), 1::bigint, 'each model is searched on its own');

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000001182"}';
select results_eq(
  $$ select right(recipe_id::text, 4) from public.search_recipes('[1,0]', 'm1', -1, 50) $$,
  $$ values ('1185') $$, 'another cook finds only their own');
set local request.jwt.claims = '{"role":"authenticated"}';
select is((select count(*) from public.search_recipes('[1,0]', 'm1', -1, 50)), 0::bigint, 'nobody finds nothing');
reset role;

select ok(not has_function_privilege('anon', 'public.search_recipes(extensions.vector, text, double precision, integer)', 'execute'),
  'signed out, it can''t be called');
select ok(has_function_privilege('authenticated', 'public.search_recipes(extensions.vector, text, double precision, integer)', 'execute'),
  'signed in, it can');

-- The daily cap.
select is(public.reserve_daily_ai_usage('10000000-0000-4000-8000-000000001181', 'library_search', current_date, 1), 1, 'a search counts');
select is(public.reserve_daily_ai_usage('10000000-0000-4000-8000-000000001181', 'library_search', current_date, 1), -1, 'and stops at the cap');
select is(public.reserve_daily_ai_usage('10000000-0000-4000-8000-000000001181', 'chat_speak', current_date, 1), 1, 'the other actions still count');

select * from finish();
rollback;
