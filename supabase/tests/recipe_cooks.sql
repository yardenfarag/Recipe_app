-- PIN-193: every cook is recorded from recipes.last_cooked_at, whichever build wrote it, and only its owner sees it.
begin;

create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000c01',
   'authenticated', 'authenticated', 'cooks-one@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000c02',
   'authenticated', 'authenticated', 'cooks-two@pinch.invalid', '', now(), '{}', '{}', now(), now());

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000c01"}';

insert into public.recipes (id, user_id, title, platform, ingredients, instructions, cook_count)
values ('20000000-0000-4000-8000-000000000c01', '10000000-0000-4000-8000-000000000c01', 'Never cooked', 'web',
        '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil"}]', 7);
select is(
  (select cook_count from public.recipes where id = '20000000-0000-4000-8000-000000000c01'),
  0, 'a recipe that was never cooked starts at 0, whatever the client sends'
);

-- What an old build sends: the last time and the note, nothing else.
update public.recipes set last_cooked_at = '2026-12-01T18:00:00Z', cook_note = null
where id = '20000000-0000-4000-8000-000000000c01';
select is(
  (select cook_count from public.recipes where id = '20000000-0000-4000-8000-000000000c01'),
  1, 'the first cook counts'
);
select is(
  (select cooked_at from public.recipe_cooks where recipe_id = '20000000-0000-4000-8000-000000000c01'),
  '2026-12-01T18:00:00Z'::timestamptz, 'and is recorded with its time'
);

update public.recipes set last_cooked_at = '2026-12-01T18:00:00Z', cook_note = 'less salt'
where id = '20000000-0000-4000-8000-000000000c01';
select is(
  (select cook_count from public.recipes where id = '20000000-0000-4000-8000-000000000c01'),
  1, 'saving the note with the same time is not another cook'
);

update public.recipes set last_cooked_at = '2026-12-01T18:20:00Z'
where id = '20000000-0000-4000-8000-000000000c01';
select is(
  (select count(*)::int from public.recipe_cooks where recipe_id = '20000000-0000-4000-8000-000000000c01'),
  1, 'a second tap within the hour is the same cook'
);

update public.recipes set last_cooked_at = '2026-12-05T18:00:00Z'
where id = '20000000-0000-4000-8000-000000000c01';
select is(
  (select cook_count from public.recipes where id = '20000000-0000-4000-8000-000000000c01'),
  2, 'cooking it another day counts again'
);

update public.recipes set cook_count = 500 where id = '20000000-0000-4000-8000-000000000c01';
select is(
  (select cook_count from public.recipes where id = '20000000-0000-4000-8000-000000000c01'),
  2, 'a client cannot set the count'
);

-- A guest's recipe moving to the account.
insert into public.recipes (id, user_id, title, platform, ingredients, instructions, last_cooked_at, cook_count)
values ('20000000-0000-4000-8000-000000000c02', '10000000-0000-4000-8000-000000000c01', 'From a guest', 'web',
        '[{"name":"rice","quantity":1,"unit":"cup"}]', '[{"step":1,"text":"Steam"}]', '2026-12-03T18:00:00Z', 4);
select is(
  (select cook_count from public.recipes where id = '20000000-0000-4000-8000-000000000c02'),
  4, 'a recipe saved with a count keeps it'
);

insert into public.recipes (id, user_id, title, platform, ingredients, instructions, last_cooked_at)
values ('20000000-0000-4000-8000-000000000c03', '10000000-0000-4000-8000-000000000c01', 'From an old guest', 'web',
        '[{"name":"oats","quantity":1,"unit":"cup"}]', '[{"step":1,"text":"Soak"}]', '2026-12-04T08:00:00Z');
select is(
  (select cook_count from public.recipes where id = '20000000-0000-4000-8000-000000000c03'),
  1, 'a cooked recipe from a build without counts starts at 1'
);

select throws_ok(
  $$ insert into public.recipe_cooks (user_id, recipe_id, cooked_at)
     values ('10000000-0000-4000-8000-000000000c01', null, now()) $$,
  '42501', null, 'clients cannot write cooks themselves'
);

delete from public.recipes where id = '20000000-0000-4000-8000-000000000c01';
select is(
  (select count(*)::int from public.recipe_cooks where recipe_id is null),
  2, 'deleting the recipe keeps its cooks'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000c02"}';
select is((select count(*)::int from public.recipe_cooks), 0, 'another user sees none of them');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select * from public.recipe_cooks $$, '42501', null, 'signed-out visitors cannot read cooks');

reset role;
delete from auth.users where id = '10000000-0000-4000-8000-000000000c01';
select is(
  (select count(*)::int from public.recipe_cooks where user_id = '10000000-0000-4000-8000-000000000c01'),
  0, 'deleting the account deletes its cooks'
);

select * from finish();
rollback;
