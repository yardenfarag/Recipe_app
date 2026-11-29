begin;

create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000a1',
   'authenticated', 'authenticated', 'flow-cook@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000a2',
   'authenticated', 'authenticated', 'flow-other@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000a3',
   'authenticated', 'authenticated', 'flow-admin@pinch.invalid', '', now(), '{}', '{}', now(), now());

update public.profiles set is_admin = true where id = '10000000-0000-4000-8000-0000000000a3';

-- Session 1 (yesterday): browsed as a guest, then signed up and picked an avatar.
-- Session 2 (an hour ago): opened a recipe.
-- Another person's session, and a guest-only session nobody signed into.
insert into public.interaction_events (user_id, guest_install_id, session_id, kind, name, screen, properties, platform, app_version, occurred_at)
values
  (null, 'install-flow-cook', '30000000-0000-4000-8000-000000000001', 'screen', '/welcome', null, '{}', 'ios', '1.0.12', now() - interval '1 day 10 minutes'),
  (null, 'install-flow-cook', '30000000-0000-4000-8000-000000000001', 'tap', 'welcome.get_started', '/welcome', '{}', 'ios', '1.0.12', now() - interval '1 day 9 minutes'),
  ('10000000-0000-4000-8000-0000000000a1', null, '30000000-0000-4000-8000-000000000001', 'auth', 'auth.signup', '/auth', '{"method":"google"}', 'ios', '1.0.12', now() - interval '1 day 8 minutes'),
  ('10000000-0000-4000-8000-0000000000a1', null, '30000000-0000-4000-8000-000000000001', 'setting', 'avatar', '/(tabs)/settings', '{"value":"pizza"}', 'ios', '1.0.12', now() - interval '1 day 5 minutes'),
  ('10000000-0000-4000-8000-0000000000a1', null, '30000000-0000-4000-8000-000000000002', 'screen', '/recipe/[id]', null, '{}', 'web', null, now() - interval '1 hour'),
  ('10000000-0000-4000-8000-0000000000a2', null, '30000000-0000-4000-8000-000000000003', 'screen', '/(tabs)', null, '{}', 'android', '1.0.12', now() - interval '30 minutes'),
  (null, 'install-someone', '30000000-0000-4000-8000-000000000004', 'screen', '/welcome', null, '{}', 'ios', '1.0.12', now() - interval '20 minutes');

select col_has_check('public', 'interaction_events', 'kind', 'interaction_events has a kind check');
select ok(
  not has_function_privilege('anon', 'public.admin_user_flow(uuid, timestamptz, int)', 'execute'),
  'anon cannot call admin_user_flow'
);

-- A signed-in person who is not an admin ---------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000000a1"}';

select throws_ok(
  $$ select public.admin_user_flow('10000000-0000-4000-8000-0000000000a1') $$,
  '42501', null, 'people cannot read their own flow'
);

select lives_ok(
  $$ select public.log_interaction_events(
       '30000000-0000-4000-8000-000000000002', 'install-flow-cook', 'web', null,
       '[{"kind":"setting","name":"theme","screen":"/(tabs)/settings","properties":{"value":"dark"}}]'::jsonb) $$,
  'the apps can log a setting'
);

-- Admin ------------------------------------------------------------------------
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000000a3"}';

select is(
  jsonb_array_length(public.admin_user_flow('10000000-0000-4000-8000-0000000000a1')->'sessions'),
  2, 'only that person''s sessions'
);

select is(
  public.admin_user_flow('10000000-0000-4000-8000-0000000000a1')->'sessions'->0->>'session_id',
  '30000000-0000-4000-8000-000000000002', 'newest session first'
);

select is(
  (select array_agg(e->>'name' order by ord)
   from jsonb_array_elements(public.admin_user_flow('10000000-0000-4000-8000-0000000000a1')->'sessions'->1->'events')
     with ordinality as t(e, ord)),
  array['/welcome', 'welcome.get_started', 'auth.signup', 'avatar'],
  'a session lists its events in order, with the guest steps from before signing up'
);

select is(
  public.admin_user_flow('10000000-0000-4000-8000-0000000000a1')->'sessions'->1->'events'->0->>'signed_in',
  'false', 'guest steps are marked as not signed in'
);

select is(
  public.admin_user_flow('10000000-0000-4000-8000-0000000000a1')->'sessions'->0->'events'->1->'properties'->>'value',
  'dark', 'a logged setting carries its value'
);

select is(
  public.admin_user_flow('10000000-0000-4000-8000-0000000000a1', null, 1)->>'has_more',
  'true', 'says when older sessions are left'
);

select is(
  public.admin_user_flow('10000000-0000-4000-8000-0000000000a1', now() - interval '2 hours', 20)->'sessions'->0->>'session_id',
  '30000000-0000-4000-8000-000000000001', 'p_before pages back to older sessions'
);

select is(
  public.admin_user_flow('10000000-0000-4000-8000-0000000000a1', now() - interval '2 hours', 20)->>'has_more',
  'false', 'and says when there are none left'
);

select * from finish();
rollback;
