begin;

create extension if not exists pgtap with schema extensions;
select plan(8);

-- Which rows of the shopping list share a line (migration 20270102090000_shopping_list_line_group, ADR 057).
-- Ann and Ben share a household. Cat is a stranger.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', v.id::uuid, 'authenticated', 'authenticated', v.email, '',
       now(), '{}', '{"locale":"en"}', now(), now()
from (values
  ('10000000-0000-4000-8000-00000000e001', 'lines-ann@pinch.invalid'),
  ('10000000-0000-4000-8000-00000000e002', 'lines-ben@pinch.invalid'),
  ('10000000-0000-4000-8000-00000000e003', 'lines-cat@pinch.invalid')
) as v(id, email);

update public.household_members
set household_id = (select household_id from public.household_members where user_id = '10000000-0000-4000-8000-00000000e001')
where user_id = '10000000-0000-4000-8000-00000000e002';

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-00000000e001"}';

insert into public.shopping_list_items (user_id, name) values ('10000000-0000-4000-8000-00000000e001', 'bread');
select is(
  (select line_group from public.shopping_list_items where name = 'bread'),
  null,
  'a row from an app that doesn''t know lines leaves the choice to the app'
);

select is(
  public.migrate_guest_shopping_list(
    '10000000-0000-4000-8000-00000000e001',
    '[{"name":"salt","line_group":"separate"},{"name":"onion","line_group":""},{"name":"rice"}]'::jsonb
  ),
  3,
  'a guest''s list moves to the account'
);
select results_eq(
  $$ select name, line_group from public.shopping_list_items where name <> 'bread' order by name $$,
  $$ values ('onion', null), ('rice', null), ('salt', 'separate') $$,
  'with the choice of line, and without one where there was none'
);
select throws_ok(
  $$ update public.shopping_list_items set line_group = repeat('x', 65) where name = 'rice' $$,
  '23514', null,
  'the value stays short'
);

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-00000000e003"}';
update public.shopping_list_items set line_group = 'mine' where true;

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-00000000e002"}';
select is(
  (select array_agg(line_group order by name) from public.shopping_list_items where line_group is not null),
  array['separate'],
  'a stranger can''t change it, and the rest of the household sees it'
);
update public.shopping_list_items set line_group = 'separate' where name = 'rice';
select is(
  (select line_group from public.shopping_list_items where name = 'rice'),
  'separate',
  'the rest of the household can change it'
);
update public.shopping_list_items set checked = true where name = 'salt';
select is(
  (select line_group from public.shopping_list_items where name = 'salt'),
  'separate',
  'ticking, as an older app does it, keeps the choice'
);

select public.leave_household();
select results_eq(
  $$ select name, line_group from public.shopping_list_items order by name $$,
  $$ values ('bread', null), ('onion', null), ('rice', 'separate'), ('salt', 'separate') $$,
  'someone who leaves takes the lines along as they were'
);

select * from finish();
rollback;
