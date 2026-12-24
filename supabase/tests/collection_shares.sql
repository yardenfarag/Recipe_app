-- Sharing a collection with a link (PIN-220): who can reach the tables, what turns a link off, and what a person has.
begin;

create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', ('10000000-0000-4000-8000-0000000000' || n)::uuid,
  'authenticated', 'authenticated', 'coll-' || n || '@pinch.invalid', '', now(), '{}', '{}', now(), now()
from unnest(array['e1', 'e2', 'e9']) n;
update public.profiles set is_admin = true where id = '10000000-0000-4000-8000-0000000000e9';
delete from public.product_events;
delete from public.collection_shares;

-- The owner's three recipes. The friend has one from the same page as the second, and an invented one from the third's.
insert into public.recipes (id, user_id, title, original_url, extraction_source, ingredients, instructions) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-0000000000e1', 'Own soup', null, null, '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil"}]'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-0000000000e1', 'Salad', 'https://x.example/salad', null, '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil"}]'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-0000000000e1', 'Cake', 'https://x.example/cake', null, '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil"}]'),
  ('20000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-0000000000e2', 'My salad', 'https://x.example/salad', null, '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil"}]'),
  ('20000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-0000000000e2', 'My cake', 'https://x.example/cake', 'invented', '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil"}]');
insert into public.collections (id, user_id, name) values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-0000000000e1', 'Shabbat'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-0000000000e2', 'Shabbat');
insert into public.collection_shares (token, collection_id, created_by, name) values
  ('collection-token-1', '30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-0000000000e1', 'Shabbat');
insert into public.collection_share_recipes (token, recipe_id, position, snapshot)
select 'collection-token-1', id, right(id::text, 1)::int, jsonb_build_object('title', title, 'original_url', original_url, 'extraction_source', extraction_source)
from public.recipes where user_id = '10000000-0000-4000-8000-0000000000e1';

select is(
  (select array_agg(owned_id order by copy_id is null, ord) from public.shared_collection_copies('collection-token-1', '10000000-0000-4000-8000-0000000000e2') with ordinality as c(id, copy_id, owned_id, ord)),
  array[null, '20000000-0000-4000-8000-000000000012', null]::uuid[],
  'the friend has the one from the same page, not one Pinch invented from it'
);
select is(
  (select array_agg(owned_id) from public.shared_collection_copies('collection-token-1', '10000000-0000-4000-8000-0000000000e1')),
  array['20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003']::uuid[],
  'the owner has all of them, in order'
);
insert into public.recipes (id, user_id, title, ingredients, instructions)
select copy_id, '10000000-0000-4000-8000-0000000000e2', 'Own soup', '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil"}]'
from public.shared_collection_copies('collection-token-1', '10000000-0000-4000-8000-0000000000e2') limit 1;
select is(
  (select owned_id = copy_id from public.shared_collection_copies('collection-token-1', '10000000-0000-4000-8000-0000000000e2') limit 1),
  true, 'a recipe without a page is known by the id its copy got'
);
select isnt(
  (select copy_id from public.shared_collection_copies('collection-token-1', '10000000-0000-4000-8000-0000000000e2') limit 1),
  (select copy_id from public.shared_collection_copies('collection-token-1', '10000000-0000-4000-8000-0000000000e9') limit 1),
  'each person''s copy has its own id'
);
select is(
  (select count(*)::int from public.shared_collection_copies('collection-token-1', '10000000-0000-4000-8000-0000000000e9') where owned_id is not null),
  0, 'another person''s recipes never count as yours'
);

-- Nobody reaches the tables or the function from an app.
select ok(not has_function_privilege('anon', 'public.shared_collection_copies(text, uuid)', 'execute'), 'anon cannot ask what a person has');
select ok(not has_function_privilege('authenticated', 'public.shared_collection_copies(text, uuid)', 'execute'), 'nor can someone signed in');
select ok(not has_function_privilege('anon', 'public.admin_collection_share_steps(integer, text, boolean)', 'execute'), 'anon cannot read the counts');

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000000e1"}';
select throws_ok($$ select * from public.collection_shares $$, '42501', null, 'links are out of reach, the owner''s too');
select throws_ok($$ select * from public.collection_share_recipes $$, '42501', null, 'so are the copies');
select throws_ok($$ select * from public.collection_share_saves $$, '42501', null, 'and who saved them');
select throws_ok($$ select public.admin_collection_share_steps() $$, '42501', null, 'people cannot read the counts');
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select * from public.collection_shares $$, '42501', null, 'signed out: nothing');
select lives_ok(
  $$ insert into public.product_events (guest_install_id, name, properties) values
     ('coll-visitor-1', 'collection_link_opened', '{"at":"page"}'), ('coll-visitor-1', 'collection_link_opened', '{"at":"page"}'),
     ('coll-visitor-1', 'collection_save_tapped', '{"at":"page","what":"all"}') $$,
  'the page can count a visit without an account'
);
reset role;

insert into public.collection_share_saves (token, saved_by, collection_id, recipes_added) values
  ('collection-token-1', '10000000-0000-4000-8000-0000000000e2', '30000000-0000-4000-8000-000000000002', 2);
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000000e9"}';
select is(
  public.admin_collection_share_steps(30, 'UTC', false),
  '{"shared":0,"opened":2,"opened_people":1,"save_tapped_people":1,"saved_people":1,"recipes_added":2}'::jsonb,
  'visits, taps and saves'
);
reset role;

-- What turns the link off.
delete from public.recipes where id = '20000000-0000-4000-8000-000000000003';
select is((select count(*)::int from public.collection_share_recipes), 2, 'a deleted recipe leaves the link');
delete from public.collections where id = '30000000-0000-4000-8000-000000000002';
select is((select collection_id from public.collection_share_saves), null, 'a friend who deletes their collection can make it again');
select is((select count(*)::int from public.collection_shares), 1, 'and the link still works');
delete from public.collections where id = '30000000-0000-4000-8000-000000000001';
select is(
  (select (select count(*) from public.collection_shares) + (select count(*) from public.collection_share_recipes) + (select count(*) from public.collection_share_saves))::int,
  0, 'deleting the collection deletes the link and its copies'
);
insert into public.collections (id, user_id, name) values ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-0000000000e1', 'Soups');
insert into public.collection_shares (token, collection_id, created_by, name) values
  ('collection-token-2', '30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-0000000000e1', 'Soups');
delete from auth.users where id = '10000000-0000-4000-8000-0000000000e1';
select is((select count(*)::int from public.collection_shares), 0, 'so does deleting the account');

select * from finish();
rollback;
