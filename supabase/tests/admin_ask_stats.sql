-- admin_ask_stats: the Ask Pinch page of the admin area.
begin;

create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000d1',
   'authenticated', 'authenticated', 'ask-cook@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000d9',
   'authenticated', 'authenticated', 'ask-admin@pinch.invalid', '', now(), '{}', '{}', now(), now());
update public.profiles set is_admin = true where id = '10000000-0000-4000-8000-0000000000d9';

-- A local database may hold other asks. Rolled back at the end.
delete from public.ai_usage_events where action = 'ask';
delete from public.ask_recipes;

insert into public.ai_usage_events (user_id, action, status, total_cost_usd, tokens_charged, metadata, created_at) values
  ('10000000-0000-4000-8000-0000000000d1', 'ask', 'ok', 0.04, 1,
   '{"clarified":false,"app_language":"en","dish":"shakshuka","cuisine":"israeli","kind":"dish","eater":"people","servings":2,"plain":true,"reused":false,"skipped":false,"ms_total":40000}', now()),
  ('10000000-0000-4000-8000-0000000000d1', 'ask', 'ok', 0.0001, 1,
   '{"clarified":false,"app_language":"en","dish":"shakshuka","cuisine":null,"kind":"dish","eater":"people","servings":2,"plain":true,"reused":true,"skipped":false,"ms_total":2000}', now()),
  -- One ask in two requests: questions, then the recipe. It leaves something out, so its dish was not saved.
  ('10000000-0000-4000-8000-0000000000d1', 'ask', 'read_ask', 0.0001, 0,
   '{"clarified":false,"app_language":"he","verdict":"ask","questions":1}', now()),
  ('10000000-0000-4000-8000-0000000000d1', 'ask', 'ok', 0.06, 1,
   '{"clarified":true,"app_language":"he","dish":null,"cuisine":null,"kind":"drink","eater":"people","servings":null,"plain":false,"reused":false,"skipped":true,"ms_total":50000}', now()),
  ('10000000-0000-4000-8000-0000000000d1', 'ask', 'read_refuse', 0.0001, 0,
   '{"clarified":false,"app_language":"en","reason":"harmful"}', now()),
  ('10000000-0000-4000-8000-0000000000d1', 'ask', 'read_error', 0, 0, '{"clarified":false,"app_language":"en"}', now()),
  -- Too old for every range.
  ('10000000-0000-4000-8000-0000000000d1', 'ask', 'ok', 0.04, 1, '{}', now() - interval '100 days'),
  ('10000000-0000-4000-8000-0000000000d1', 'remix', 'ok', 9, 0, '{"dish":"not an ask"}', now()),
  ('10000000-0000-4000-8000-0000000000d9', 'ask', 'ok', 0.04, 1,
   '{"clarified":false,"app_language":"en","dish":"admin soup","kind":"dish","eater":"people","servings":4,"plain":true,"reused":false}', now());
insert into public.ask_recipes (reuse_key, language, dish, recipe)
values ('v1|en|dish|shakshuka|2|', 'en', 'Shakshuka', '{"title":"Shakshuka"}');

select ok(
  not has_function_privilege('anon', 'public.admin_ask_stats(integer, text, boolean)', 'execute'),
  'anon cannot call admin_ask_stats'
);
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000000d1"}';
select throws_ok($$ select public.admin_ask_stats() $$, '42501', null, 'people cannot read the statistics');

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000000d9"}';
create temp table s on commit drop as select public.admin_ask_stats(7, 'UTC', false) as r;

select is((select (r->>'asks')::int from s), 5, 'an ask sent again with its answers counts once');
select is((select (r->>'recipes')::int from s), 3, 'recipes made, without the admin''s');
select is((select (r->>'people')::int from s), 1, 'people who asked');
select is((select (r->>'failed')::int from s), 1, 'an error is a failure; a refusal and a question are not');
select is((select r->'refusals' from s), '[{"label":"harmful","count":1}]'::jsonb, 'refusals by reason');
select is(
  (select array[r->>'questions_asked', r->>'questions_followed', r->>'recipes_skipped'] from s),
  array['1', '1', '1'], 'questions, and what came of them'
);
select is(
  (select array[r->>'plain', r->>'reused', r->>'kept'] from s),
  array['2', '1', '1'], 'plain asks, reused recipes and the kept ones'
);
select is((select (r->>'written_cost_usd')::numeric from s), 0.05, 'what a written recipe costs, reused ones left out');
select is(
  (select array[(r->>'written_ms')::numeric, (r->>'reused_ms')::numeric] from s),
  array[45000, 2000]::numeric[], 'and how long each takes'
);
select is((select r->'dishes' from s), '[{"label":"shakshuka","count":2,"reused":1}]'::jsonb, 'dishes, with how many were reused');
select is((select (r->>'dishes_hidden')::int from s), 1, 'a dish that was not saved is counted');
select is(
  (select r->'servings' from s), '[{"label":"2","count":2},{"label":null,"count":1}]'::jsonb,
  'servings, also when the ask did not say'
);
select is(
  (select r->'eaters' from s), '[{"label":"people","count":2},{"label":"drink","count":1}]'::jsonb,
  'what the recipes are, with drinks apart'
);
select is((select jsonb_array_length(r->'days') from s), 7, 'every day of the range is there');
select is((select (public.admin_ask_stats(7, 'UTC', true)->>'recipes')::int), 4, 'admins count when asked for');
select is(
  (select jsonb_array_length(public.admin_ask_stats(365, 'nowhere', false)->'days')), 90,
  'no range is longer than the details are kept'
);

select * from finish();
rollback;
