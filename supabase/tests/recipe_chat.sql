begin;

create extension if not exists pgtap with schema extensions;
select plan(40);

-- PIN-245 (migration 20261220235917_recipe_chat): Pinchat's switch, its tables, its daily caps and its 90-day rule.
-- The switch's 'web' place (the web app for everyone, the phone apps for admins) is 20261229100000_recipe_chat_web_only.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000c4a01',
   'authenticated', 'authenticated', 'chat-cook@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000c4a02',
   'authenticated', 'authenticated', 'chat-admin@pinch.invalid', '', now(), '{}', '{}', now(), now());
insert into public.profiles (id, email) values
  ('10000000-0000-4000-8000-0000000c4a01', 'chat-cook@pinch.invalid'),
  ('10000000-0000-4000-8000-0000000c4a02', 'chat-admin@pinch.invalid')
on conflict (id) do nothing;
update public.profiles set is_admin = true where id = '10000000-0000-4000-8000-0000000c4a02';

-- ── The switch ──
select is((select access from public.recipe_chat_settings), 'admins', 'Pinchat starts on for admins only');
select throws_ok(
  $$ insert into public.recipe_chat_settings (id, access) values (false, 'everyone') $$,
  '23514', null, 'the settings table holds one row');

-- ── The tables are closed to the apps ──
select ok(
  not has_table_privilege('anon', 'public.recipe_chat_settings', 'select')
  and not has_table_privilege('authenticated', 'public.recipe_chat_settings', 'select')
  and not has_table_privilege('authenticated', 'public.recipe_chat_settings', 'update'),
  'the apps cannot read or write the switch directly');
select ok(
  not has_table_privilege('anon', 'public.recipe_chat_suggestions', 'select')
  and not has_table_privilege('authenticated', 'public.recipe_chat_suggestions', 'select')
  and not has_table_privilege('authenticated', 'public.recipe_chat_suggestions', 'insert'),
  'the apps cannot read or write suggested questions');
select ok(
  not has_table_privilege('authenticated', 'public.recipe_chat_votes', 'select')
  and not has_table_privilege('authenticated', 'public.recipe_chat_votes', 'insert'),
  'the apps cannot read or write votes');
select ok(
  not has_table_privilege('anon', 'public.recipe_chat_reports', 'select')
  and not has_table_privilege('authenticated', 'public.recipe_chat_reports', 'select')
  and not has_table_privilege('authenticated', 'public.recipe_chat_reports', 'insert')
  and not has_table_privilege('authenticated', 'public.recipe_chat_reports', 'delete'),
  'the apps cannot read, write or delete reports');
select ok(
  not has_function_privilege('anon', 'public.admin_set_recipe_chat_access(text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_recipe_chat_reports(integer, timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.admin_recipe_chat_report_photo(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_recipe_chat_overview(integer)', 'execute')
  and not has_function_privilege('anon', 'public.admin_delete_recipe_chat_report(uuid)', 'execute'),
  'a guest cannot call the admin functions');
select ok(
  has_function_privilege('anon', 'public.recipe_chat_enabled(text)', 'execute')
  and has_function_privilege('authenticated', 'public.recipe_chat_enabled(text)', 'execute'),
  'both apps can ask whether Pinchat is on, signed in or not');
select is(
  (select count(*)::int from pg_proc where proname = 'recipe_chat_enabled' and pronamespace = 'public'::regnamespace), 1,
  'there is one recipe_chat_enabled, so a call without arguments has one place to go');

-- ── Daily caps ──
select is(public.reserve_daily_ai_usage('10000000-0000-4000-8000-0000000c4a01', 'chat_question', current_date, 2), 1,
          'a question is a daily-capped action');
select is(public.reserve_daily_ai_usage('10000000-0000-4000-8000-0000000c4a01', 'chat_question', current_date, 2), 2,
          'and counts up');
select is(public.reserve_daily_ai_usage('10000000-0000-4000-8000-0000000c4a01', 'chat_question', current_date, 2), -1,
          'and stops at its limit');
select ok(public.refund_daily_ai_usage('10000000-0000-4000-8000-0000000c4a01', 'chat_question', current_date),
          'a question that did not count is given back');
select is(public.reserve_daily_ai_usage('10000000-0000-4000-8000-0000000c4a01', 'chat_question', current_date, 2), 2,
          'so the cook can ask again');
select lives_ok(
  $$ select public.reserve_daily_ai_usage('10000000-0000-4000-8000-0000000c4a01', a, current_date, 5)
     from unnest(array['chat_photo', 'chat_rejected_photo', 'chat_attempt', 'chat_suggest', 'chat_vote', 'chat_report', 'chat_fixed', 'chat_speak']) a $$,
  'the other Pinchat actions are capped too');

-- ── Reports: kept 90 days, gone with the account ──
insert into public.recipe_chat_reports
  (id, answer_id, user_id, recipe_kind, question, answer, photo, model, outcome, language_code, created_at)
values
  ('30000000-0000-4000-8000-0000000c4a01', '40000000-0000-4000-8000-0000000c4a01', '10000000-0000-4000-8000-0000000c4a01',
   'library', 'Is it done?', 'It looks pale.', '\xffd8ffe0'::bytea, 'test/model', 'answered', 'en', now() - interval '91 days'),
  ('30000000-0000-4000-8000-0000000c4a02', '40000000-0000-4000-8000-0000000c4a02', '10000000-0000-4000-8000-0000000c4a01',
   'hub', 'Can I freeze it?', 'Yes, for 3 months.', null, 'test/model', 'answered', 'en', now() - interval '2 days');
insert into public.recipe_chat_suggestions (content_key, language_code, questions, created_at) values
  (repeat('a', 64), 'en', '["Can I make this ahead?"]', now() - interval '181 days'),
  (repeat('b', 64), 'en', '["Can I freeze it?"]', now());
insert into public.recipe_chat_votes (answer_id, vote, model, outcome, language_code, recipe_kind) values
  ('40000000-0000-4000-8000-0000000c4a02', 'up', 'test/model', 'answered', 'en', 'hub'),
  ('40000000-0000-4000-8000-0000000c4a03', 'down', 'test/model', 'answered', 'he', 'library');

select public.purge_expired_personal_data();
select is((select count(*)::int from public.recipe_chat_reports), 1, 'a report is deleted after 90 days');
select is((select count(*)::int from public.recipe_chat_suggestions), 1, 'old suggested questions are deleted');
select is((select count(*)::int from public.recipe_chat_votes), 2, 'votes hold no personal data and stay');
select ok(
  not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'recipe_chat_votes' and column_name in ('user_id', 'question', 'answer')
  ),
  'a vote has no cook and no text');

-- ── As a signed-in cook who is not an admin ──
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000c4a01"}';

select is(public.recipe_chat_enabled(), false, 'with the switch on admins, Pinchat is off for other cooks');
select is(public.recipe_chat_enabled('web'), false, 'in the web app too');
select throws_ok($$ select public.admin_set_recipe_chat_access('everyone') $$, '42501', null, 'a cook cannot turn the switch');
select throws_ok($$ select public.admin_recipe_chat_reports() $$, '42501', null, 'a cook cannot read reports');
select throws_ok(
  $$ select public.admin_recipe_chat_report_photo('30000000-0000-4000-8000-0000000c4a02') $$,
  '42501', null, 'a cook cannot read a report''s photo');
select throws_ok($$ select public.admin_recipe_chat_overview() $$, '42501', null, 'a cook cannot read the statistics');

-- ── As an admin ──
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000c4a02"}';

select is(public.recipe_chat_enabled(), true, 'and on for admins');
select is(jsonb_array_length(public.admin_recipe_chat_reports()), 1, 'an admin reads the reports');
select throws_ok($$ select public.admin_set_recipe_chat_access('some') $$, '22023', null, 'the switch takes only its four values');

-- ── Web only: every cook in the web app, admins in the phone apps ──
select is(public.admin_set_recipe_chat_access('web'), 'web', 'an admin opens the web app alone');
select is(public.recipe_chat_enabled(), true, 'on web only, an admin still has it on a phone');
select is(public.recipe_chat_enabled('web'), true, 'and in the web app');

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000c4a01"}';
select is(public.recipe_chat_enabled('web'), true, 'on web only, a cook has it in the web app');
select is(public.recipe_chat_enabled(), false, 'and not on a phone, which says nothing about itself');
select is(public.recipe_chat_enabled('phone'), false, 'whatever a phone would call itself');
select is(public.recipe_chat_enabled('WEB'), false, 'and only the exact word counts as the web');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is(public.recipe_chat_enabled('web'), true, 'on web only, a guest in the web app sees the button and is asked to sign in');
select is(public.recipe_chat_enabled(), false, 'and a guest on a phone sees nothing');

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000c4a02"}';
select is(public.admin_set_recipe_chat_access('everyone'), 'everyone', 'an admin turns the switch');

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000c4a01"}';
select is(public.recipe_chat_enabled(), true, 'on for everyone, it is on for every cook on a phone');
select is(public.recipe_chat_enabled('web'), true, 'and in the web app');

select * from finish();
rollback;
