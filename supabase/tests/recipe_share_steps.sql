-- admin_share_steps and its product events (PIN-219).
begin;

create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000d1',
   'authenticated', 'authenticated', 'steps-sender@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000d2',
   'authenticated', 'authenticated', 'steps-new@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000d3',
   'authenticated', 'authenticated', 'steps-old@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000d9',
   'authenticated', 'authenticated', 'steps-admin@pinch.invalid', '', now(), '{}', '{}', now(), now());

-- Only this test's rows count.
delete from public.product_events;
delete from public.recipe_share_claims;

update public.profiles set created_at = now() - interval '90 days'
where id in ('10000000-0000-4000-8000-0000000000d1', '10000000-0000-4000-8000-0000000000d3');
update public.profiles set is_admin = true where id = '10000000-0000-4000-8000-0000000000d9';

insert into public.recipe_shares (token, created_by, snapshot) values
  ('steps-token', '10000000-0000-4000-8000-0000000000d1', '{"title":"Steps soup"}');
insert into public.recipes (id, user_id, title, ingredients, instructions)
select ('20000000' || substr(id::text, 9))::uuid, id, 'Steps soup', '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil"}]'
from public.profiles where id::text like '10000000-0000-4000-8000-0000000000d_';
insert into public.recipe_share_claims (token, claimed_by, recipe_id)
select 'steps-token', user_id, id from public.recipes
where user_id::text in (
  '10000000-0000-4000-8000-0000000000d2', '10000000-0000-4000-8000-0000000000d3', '10000000-0000-4000-8000-0000000000d9'
);

insert into public.product_events (user_id, guest_install_id, name, properties, created_at) values
  ('10000000-0000-4000-8000-0000000000d1', 'steps-sender-phone', 'recipe_share_started', '{"kind":"photo"}', now()),
  ('10000000-0000-4000-8000-0000000000d1', 'steps-sender-phone', 'recipe_shared', '{"kind":"photo","outcome":"shared"}', now()),
  ('10000000-0000-4000-8000-0000000000d1', 'steps-sender-phone', 'recipe_share_started', '{"kind":"link"}', now()),
  ('10000000-0000-4000-8000-0000000000d1', 'steps-sender-phone', 'recipe_share_started', '{"kind":"link"}', now() - interval '60 days'),
  -- One visitor who opened the page twice, and one who went on to Save.
  (null, 'steps-visitor-1', 'share_link_opened', '{"at":"page"}', now()),
  (null, 'steps-visitor-1', 'share_link_opened', '{"at":"page"}', now()),
  (null, 'steps-visitor-2', 'share_link_opened', '{"at":"page"}', now()),
  (null, 'steps-visitor-2', 'share_save_tapped', '{"at":"page"}', now()),
  -- The admin's own browser, signed out, trying a link.
  ('10000000-0000-4000-8000-0000000000d9', 'steps-admin-browser', 'recipe_cooked', '{}', now()),
  (null, 'steps-admin-browser', 'share_link_opened', '{"at":"page"}', now());

select ok(
  not has_function_privilege('anon', 'public.admin_share_steps(integer, text, boolean)', 'execute'),
  'anon cannot call admin_share_steps'
);

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select lives_ok(
  $$ insert into public.product_events (guest_install_id, name, properties) values ('steps-visitor-3', 'share_link_opened', '{"at":"app"}') $$,
  'the share page can record a visit without an account'
);

reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000000d1"}';
select throws_ok($$ select public.admin_share_steps() $$, '42501', null, 'people cannot read the steps');

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000000d9"}';
create temp table steps on commit drop as select public.admin_share_steps(30, 'UTC', false) as s;

select is(
  (select s - array['opened','opened_people','save_tapped_people','saved','saved_people','new_people'] from steps),
  '{"started":2,"started_photo":1,"shared":1,"shared_photo":1}'::jsonb,
  'shares started and sent in the period, and how many were a picture'
);
select is(
  (select array[(s->>'opened')::int, (s->>'opened_people')::int, (s->>'save_tapped_people')::int] from steps),
  array[4, 3, 1],
  'visits, the people behind them, and who tapped Save, without the admin''s browser'
);
select is((select (s->>'saved_people')::int from steps), 2, 'people who saved, without the admin');
select is((select (s->>'new_people')::int from steps), 1, 'only an account made just before the save came from the link');
select is((public.admin_share_steps(30, 'UTC', true)->>'opened_people')::int, 4, 'admins count when asked for');

select * from finish();
rollback;
