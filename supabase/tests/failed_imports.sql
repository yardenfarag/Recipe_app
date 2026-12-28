begin;

create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, '', now(), '{}', '{}', now(), now()
from (values
  ('25100000-0000-4000-8000-0000000000a1', 'fi-cook@pinch.invalid'),
  ('25100000-0000-4000-8000-0000000000a2', 'fi-other@pinch.invalid'),
  ('25100000-0000-4000-8000-0000000000a3', 'fi-admin@pinch.invalid')
) as u(id, email);
update public.profiles set is_admin = true where id = '25100000-0000-4000-8000-0000000000a3';

insert into public.recipes (
  id, user_id, title, ingredients, instructions, servings, extraction_status, extraction_source, platform, diets,
  cook_note, is_favorite, kitchen_adapted_summary
)
select id::uuid, owner::uuid, title,
  '[{"name":"flour","quantity":1,"unit":"cup"}]', '[{"step":1,"text":"Mix."}]', 4, status, 'photo', 'photo',
  array['vegetarian'], 'my own note', true, adapted
from (values
  ('25100000-0000-4000-8000-0000000000b1', '25100000-0000-4000-8000-0000000000a3', 'Cake', 'full', null),
  ('25100000-0000-4000-8000-0000000000b2', '25100000-0000-4000-8000-0000000000a3', 'Half a cake', 'partial', null),
  ('25100000-0000-4000-8000-0000000000b3', '25100000-0000-4000-8000-0000000000a3', 'Vegan cake', 'full', 'No eggs'),
  ('25100000-0000-4000-8000-0000000000b4', '25100000-0000-4000-8000-0000000000a2', 'Not the admin''s', 'full', null)
) as r(id, owner, title, status, adapted);
insert into public.recipe_translations (recipe_id, language_code, title, ingredients, instructions, translation_version)
values ('25100000-0000-4000-8000-0000000000b1', 'he', 'עוגה', '[{"name":"קמח"}]', '[{"step":1,"text":"לערבב."}]', 1);

create function pg_temp.fail(p_key text, p_code text default 'site_busy') returns void language sql as $$
  select public.record_failed_import('25100000-0000-4000-8000-0000000000a1', p_key, 'https://x.example/' || p_key, 'web', p_code, 'boom', 'he')
$$;
create function pg_temp.case_id(p_key text) returns uuid language sql security definer as $$
  select id from public.failed_imports where link_key = p_key and user_id = '25100000-0000-4000-8000-0000000000a1'
$$;
grant execute on function pg_temp.case_id(text) to authenticated;
create function pg_temp.words() returns jsonb language sql as $$
  select '{"en":{"title":"Here","body":"Your cake","primaryLabel":"Open"},"he":{"title":"הנה","body":"העוגה","primaryLabel":"לפתוח"}}'::jsonb
$$;
grant execute on function pg_temp.words() to authenticated;

-- One case per cook and link -----------------------------------------------------
select pg_temp.fail('one');
select pg_temp.fail('one', 'site_blocked');
select pg_temp.fail('two');
select is((select tries from public.failed_imports where id = pg_temp.case_id('one')), 2, 'another try adds to the case');
select is((select failure_code from public.failed_imports where id = pg_temp.case_id('one')), 'site_blocked', 'and keeps the latest reason');

update public.failed_imports set status = 'worked', closed_at = now() where id = pg_temp.case_id('two');
select pg_temp.fail('two');
select is((select status from public.failed_imports where id = pg_temp.case_id('two')), 'open', 'one that had worked opens again when it fails again');

-- Who can reach it ----------------------------------------------------------------
select ok(not has_table_privilege('authenticated', 'public.failed_imports', 'select'), 'users cannot read the table');
select ok(not has_table_privilege('anon', 'public.failed_imports', 'select'), 'nor can signed-out callers');
select ok(not has_function_privilege('authenticated', 'public.record_failed_import(uuid,text,text,text,text,text,text)', 'execute'), 'users cannot write cases');
select ok(not has_function_privilege('anon', 'public.admin_failed_imports(boolean,boolean)', 'execute'), 'signed-out callers cannot list');
select ok(not has_function_privilege('anon', 'public.admin_send_failed_import(uuid,uuid,jsonb,boolean)', 'execute'), 'signed-out callers cannot send');
select ok(not has_function_privilege('anon', 'public.admin_dismiss_failed_import(uuid,boolean)', 'execute'), 'signed-out callers cannot dismiss');

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"25100000-0000-4000-8000-0000000000a1"}';
select throws_ok($$ select public.admin_failed_imports() $$, '42501', 'admin_only', 'a cook cannot list');
select throws_ok(
  $$ select public.admin_send_failed_import(pg_temp.case_id('one'), '25100000-0000-4000-8000-0000000000b1', pg_temp.words()) $$,
  '42501', 'admin_only', 'a cook cannot send'
);
select throws_ok($$ select public.admin_dismiss_failed_import(pg_temp.case_id('one')) $$, '42501', 'admin_only', 'a cook cannot dismiss');

-- An admin ------------------------------------------------------------------------
set local request.jwt.claims = '{"role":"authenticated","sub":"25100000-0000-4000-8000-0000000000a3"}';
select is(
  (select count(*)::int from jsonb_array_elements(public.admin_failed_imports()) c where c->>'email' = 'fi-cook@pinch.invalid'),
  2, 'an admin sees the open cases'
);
select throws_ok(
  $$ select public.admin_send_failed_import(pg_temp.case_id('one'), '25100000-0000-4000-8000-0000000000b2', pg_temp.words()) $$,
  '22023', 'recipe_incomplete', 'an incomplete recipe is refused'
);
select throws_ok(
  $$ select public.admin_send_failed_import(pg_temp.case_id('one'), '25100000-0000-4000-8000-0000000000b3', pg_temp.words()) $$,
  '22023', 'recipe_adapted', 'one changed for the admin''s kitchen is refused'
);
select throws_ok(
  $$ select public.admin_send_failed_import(pg_temp.case_id('one'), '25100000-0000-4000-8000-0000000000b4', pg_temp.words()) $$,
  'P0002', 'recipe_not_found', 'somebody else''s recipe is refused'
);
select throws_ok(
  $$ select public.admin_send_failed_import(pg_temp.case_id('one'), '25100000-0000-4000-8000-0000000000b1', '{"he":{"title":"x","body":"y"}}') $$,
  '23514', null, 'a message with no English is refused'
);
reset role;
select is((select count(*)::int from public.recipes where user_id = '25100000-0000-4000-8000-0000000000a1'), 0, 'and a refused message adds no recipe');

set local role authenticated;
select lives_ok(
  $$ select public.admin_send_failed_import(pg_temp.case_id('one'), '25100000-0000-4000-8000-0000000000b1', pg_temp.words()) $$,
  'the recipe and the message go together'
);
select throws_ok(
  $$ select public.admin_send_failed_import(pg_temp.case_id('one'), '25100000-0000-4000-8000-0000000000b1', pg_temp.words()) $$,
  '55000', 'case_closed', 'sending twice is refused'
);
reset role;

select results_eq(
  $$ select title, original_url, platform, diets, cook_note, is_favorite from public.recipes where user_id = '25100000-0000-4000-8000-0000000000a1' $$,
  $$ values ('Cake'::text, 'https://x.example/one'::text, 'web'::text, array['vegetarian'], null::text, false) $$,
  'the cook has one copy, with their link and without the admin''s note and heart'
);
select is(
  (select t.title from public.recipe_translations t join public.failed_imports f on f.recipe_id = t.recipe_id where f.id = pg_temp.case_id('one')),
  'עוגה', 'its translations come along'
);
select is(
  (select m.content from public.in_app_messages m join public.failed_imports f on f.message_id = m.id where f.id = pg_temp.case_id('one')),
  pg_temp.words(), 'the message has exactly the words that were approved'
);

-- The cook, and nobody else, gets the message -----------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"25100000-0000-4000-8000-0000000000a2"}';
select is(
  (select count(*)::int from public.get_in_app_messages('ios', '1.0.13', 'he') m where m.content = pg_temp.words()),
  0, 'another cook does not see it'
);
set local request.jwt.claims = '{"role":"authenticated","sub":"25100000-0000-4000-8000-0000000000a1"}';
select is(
  (select m.primary_action->>'href' from public.get_in_app_messages('ios', '1.0.13', 'he') m where m.content = pg_temp.words()),
  (select '/recipe/' || r.id from public.recipes r where r.user_id = '25100000-0000-4000-8000-0000000000a1'),
  'the cook does, and its button opens their copy'
);
select public.record_in_app_message_event(
  (select m.id from public.get_in_app_messages('ios', '1.0.13', 'he') m where m.content = pg_temp.words()), 'seen');

set local request.jwt.claims = '{"role":"authenticated","sub":"25100000-0000-4000-8000-0000000000a3"}';
select ok(
  (select (c->>'seen_at') is not null and c->>'status' = 'sent' and c->>'recipe_title' = 'Cake'
   from jsonb_array_elements(public.admin_failed_imports(false)) c where c->>'id' = pg_temp.case_id('one')::text),
  'the admin sees that the cook saw it'
);

-- Set aside and back ----------------------------------------------------------------
select lives_ok($$ select public.admin_dismiss_failed_import(pg_temp.case_id('two')) $$, 'a case can be set aside');
select throws_ok(
  $$ select public.admin_send_failed_import(pg_temp.case_id('two'), '25100000-0000-4000-8000-0000000000b1', pg_temp.words()) $$,
  '55000', 'case_closed', 'nothing is sent for one that was set aside'
);
select lives_ok($$ select public.admin_dismiss_failed_import(pg_temp.case_id('two'), false) $$, 'and brought back');
select throws_ok(
  $$ select public.admin_dismiss_failed_import(pg_temp.case_id('one'), false) $$,
  '55000', 'case_closed', 'one that was sent stays closed'
);
reset role;
select pg_temp.fail('one');
select is((select status from public.failed_imports where id = pg_temp.case_id('one')), 'sent', 'even when the cook tries the link again');

-- Limits and clean-up -------------------------------------------------------------------
select pg_temp.fail('many-' || i) from generate_series(1, 60) i;
select is(
  (select count(*)::int from public.failed_imports where user_id = '25100000-0000-4000-8000-0000000000a1'),
  50, 'a cook has at most 50 cases'
);
select is(
  (select count(*)::int from cron.job where jobname = 'pinch-delete-old-failed-imports'), 1, 'old cases are deleted by a job'
);
delete from auth.users where id = '25100000-0000-4000-8000-0000000000a1';
select is(
  (select count(*)::int from public.failed_imports where user_id = '25100000-0000-4000-8000-0000000000a1'),
  0, 'the cases go with the account'
);

select * from finish();
rollback;
