-- PIN-204 / PIN-206: a remix's kept answer and its takes so far. Written by transform-recipe (service role), read by
-- the owner only.
begin;

create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000b01',
   'authenticated', 'authenticated', 'remix-one@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000b02',
   'authenticated', 'authenticated', 'remix-two@pinch.invalid', '', now(), '{}', '{}', now(), now());

-- A streamed remix: the first take is kept before there is a whole answer.
select lives_ok(
  $$ insert into public.remix_results (request_id, user_id, partial_takes)
     values ('20000000-0000-4000-8000-000000000b01', '10000000-0000-4000-8000-000000000b01',
             '[{"id":"t1","name":"Crispy tofu"}]') $$,
  'a row can hold the takes so far without a whole answer'
);

select lives_ok(
  $$ insert into public.remix_results (request_id, user_id, response)
     values ('20000000-0000-4000-8000-000000000b01', '10000000-0000-4000-8000-000000000b01', '{"status":"ok"}')
     on conflict (request_id) do update set response = excluded.response $$,
  'the whole answer is added to the same row'
);

select is(
  (select partial_takes -> 0 ->> 'name' from public.remix_results where request_id = '20000000-0000-4000-8000-000000000b01'),
  'Crispy tofu',
  'the takes so far stay with the answer'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000b01"}';

select is(
  (select count(*)::int from public.remix_results where partial_takes is not null),
  1,
  'the owner reads their takes so far'
);

select throws_ok(
  $$ update public.remix_results set partial_takes = '[]' $$,
  '42501',
  null,
  'the owner cannot change them'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000b02"}';

select is(
  (select count(*)::int from public.remix_results),
  0,
  'another user reads nothing'
);

reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select throws_ok(
  $$ select count(*) from public.remix_results $$,
  '42501',
  null,
  'signed-out visitors cannot read remix results'
);

select * from finish();
rollback;
