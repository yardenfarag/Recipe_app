begin;

create extension if not exists pgtap with schema extensions;
select plan(13);

-- Migration 20261220170000_ask_recipe_reuse: a plain Ask recipe is given to other cooks, never twice to the same one.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', ('10000000-0000-4000-8000-0000000a600' || n)::uuid,
       'authenticated', 'authenticated', 'ask-reuse-' || n || '@pinch.invalid', '', now(), '{}', '{}', now(), now()
from generate_series(1, 2) n;
insert into public.profiles (id, email)
select ('10000000-0000-4000-8000-0000000a600' || n)::uuid, 'ask-reuse-' || n || '@pinch.invalid'
from generate_series(1, 2) n
on conflict (id) do nothing;

create temp table t (name text primary key, id uuid);
-- The first cook's, then the second's.
\set one '''10000000-0000-4000-8000-0000000a6001'''
\set two '''10000000-0000-4000-8000-0000000a6002'''

-- Only the server -------------------------------------------------------------
select ok(
  not has_table_privilege('authenticated', 'public.ask_recipes', 'select')
  and not has_table_privilege('anon', 'public.ask_recipes', 'select')
  and not has_table_privilege('authenticated', 'public.ask_recipe_cooks', 'select'),
  'clients cannot read the kept recipes or who got them');
select ok(
  not has_function_privilege('authenticated', 'public.find_ask_recipe(uuid, text, boolean)', 'execute')
  and not has_function_privilege('authenticated', 'public.give_ask_recipe(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.keep_ask_recipe(uuid, text, text, text, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.find_ask_recipe(uuid, text, boolean)', 'execute'),
  'nor call the functions');

-- Giving ----------------------------------------------------------------------
insert into t values ('first', public.keep_ask_recipe(:one, 'pgtap|shakshuka', 'en', 'Shakshuka', '{"title":"Shakshuka"}'));
select is((select count(*)::int from public.find_ask_recipe(:one, 'pgtap|shakshuka')), 0, 'the cook it was written for doesn''t get it again');
select is((select id from public.find_ask_recipe(:one, 'pgtap|shakshuka', true)), (select id from t where name = 'first'),
          'unless the same request came twice');
select is((select recipe->>'title' from public.find_ask_recipe(:two, 'pgtap|shakshuka')), 'Shakshuka', 'another cook does');
select is((select count(*)::int from public.find_ask_recipe(:two, 'pgtap|lasagna')), 0, 'only for the same key');

select public.give_ask_recipe(:two, (select id from t where name = 'first'));
select public.give_ask_recipe(:two, (select id from t where name = 'first'));
select is((select times_given from public.ask_recipes where id = (select id from t where name = 'first')), 2, 'each cook counts once');
select is((select count(*)::int from public.find_ask_recipe(:two, 'pgtap|shakshuka')), 0, 'and then doesn''t get it again');

insert into t values ('second', public.keep_ask_recipe(:two, 'pgtap|shakshuka', 'en', 'Shakshuka', '{"title":"Another shakshuka"}'));
select is((select id from public.find_ask_recipe(:one, 'pgtap|shakshuka')), (select id from t where name = 'second'),
          'the first cook asking again gets the other one');

-- Time ------------------------------------------------------------------------
update public.ask_recipe_cooks set given_at = now() - interval '2 days' where user_id = :one;
select is((select id from public.find_ask_recipe(:one, 'pgtap|shakshuka', true)), (select id from t where name = 'second'),
          'a repeated request only reaches back a day');
update public.ask_recipes set created_at = now() - interval '91 days' where id = (select id from t where name = 'second');
select is((select count(*)::int from public.find_ask_recipe(:one, 'pgtap|shakshuka')), 0, 'an old recipe isn''t given');
select public.keep_ask_recipe(:one, 'pgtap|lasagna', 'en', 'Lasagna', '{"title":"Lasagna"}');
select is((select count(*)::int from public.ask_recipes where id = (select id from t where name = 'second')), 0, 'and is deleted by the next one kept');

-- Deleting an account ----------------------------------------------------------
delete from public.profiles where id = :two;
select is((select count(*)::int from public.ask_recipe_cooks where user_id = :two), 0, 'a deleted account leaves no trace of what it asked for');

select * from finish();
rollback;
