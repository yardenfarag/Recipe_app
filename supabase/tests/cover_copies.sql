begin;

create extension if not exists pgtap with schema extensions;
select plan(21);

-- PIN-258: photos waiting for their small copies.

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000002581', 'authenticated', 'authenticated',
  'covers@pinch.invalid', '', now(), '{}', '{}', now(), now());
delete from public.cover_copy_queue;

create function pg_temp.url(p_path text) returns text language sql as $$
  select 'https://p.supabase.co/storage/v1/object/public/recipe-thumbnails/' || p_path;
$$;
insert into storage.objects (bucket_id, name)
select 'recipe-thumbnails', n from unnest(array['web/t258-a.jpg', 'web/t258-b.png', 'web/t258-c.webp', 'photo/me/t258-d.jpg',
  'web/t258-old.jpg', 'web/t258-old.jpg.card.jpg', 'web/t258-old.jpg.row.jpg', 'web/t258-old.jpg.dot.jpg']) n;

-- Which addresses can have copies.
select is(public.cover_copy_path(pg_temp.url('web/a-1.jpg')), 'web/a-1.jpg', 'one of our JPEGs');
select is(public.cover_copy_path(pg_temp.url('ai/a.png')), 'ai/a.png', 'or PNGs');
select is(public.cover_copy_path(pg_temp.url('web/a.webp')), null, 'not a WebP, which the function can''t read');
select is(public.cover_copy_path(pg_temp.url('web/a.jpg.card.jpg')), null, 'not a copy');
select is(public.cover_copy_path(pg_temp.url('web/a.jpg') || '?x=1'), null, 'not one with a query');
select is(public.cover_copy_path('https://i.ytimg.com/vi/abc/mqdefault.jpg'), null, 'not another site''s');
select is(public.cover_copy_path(null), null, 'nor no photo at all');

-- Saving a recipe, as the app does it.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000002581"}';
insert into public.recipes (id, user_id, title, image_url, ingredients, instructions)
values ('20000000-0000-4000-8000-000000002581', '10000000-0000-4000-8000-000000002581', 'Soup', pg_temp.url('web/t258-a.jpg'), '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Poach"}]'),
       ('20000000-0000-4000-8000-000000002582', '10000000-0000-4000-8000-000000002581', 'Soup again', pg_temp.url('web/t258-a.jpg'), '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Poach"}]'),
       ('20000000-0000-4000-8000-000000002583', '10000000-0000-4000-8000-000000002581', 'Old', pg_temp.url('web/t258-old.jpg'), '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Poach"}]'),
       ('20000000-0000-4000-8000-000000002584', '10000000-0000-4000-8000-000000002581', 'No file', pg_temp.url('web/t258-none.jpg'), '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Poach"}]'),
       ('20000000-0000-4000-8000-000000002585', '10000000-0000-4000-8000-000000002581', 'WebP', pg_temp.url('web/t258-c.webp'), '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Poach"}]');
reset role;
select results_eq('select path from public.cover_copy_queue', array['web/t258-a.jpg'],
  'a photo is queued once, and not when it has its copies, isn''t there or can''t be read');

update public.recipes set title = 'Soup 2', is_favorite = true where id = '20000000-0000-4000-8000-000000002581';
update public.recipes set cook_photo_url = pg_temp.url('photo/me/t258-d.jpg') where id = '20000000-0000-4000-8000-000000002581';
select set_eq('select path from public.cover_copy_queue', array['web/t258-a.jpg', 'photo/me/t258-d.jpg'], 'the cook''s own photo is queued too');

insert into public.recipe_cards (canonical_key, canonical_url, original_url, platform, title, ingredients, instructions, image_url)
values ('web:t258', 'https://t258.invalid', 'https://t258.invalid', 'web', 'Card', '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Poach"}]', pg_temp.url('web/t258-b.png'));
select is((select count(*) from public.cover_copy_queue where path = 'web/t258-b.png'), 1::bigint, 'and a Hub card''s');

-- Handing them out. (now() stands still inside a test.)
update public.cover_copy_queue set next_try_at = now() - interval '1 hour' where path = 'web/t258-a.jpg';
select is(public.claim_cover_copy(), 'web/t258-a.jpg', 'the one that waited longest comes first');
select ok((select attempts = 1 and next_try_at = now() + interval '10 minutes' from public.cover_copy_queue where path = 'web/t258-a.jpg'),
  'and is held, so two runs don''t both make it');
select isnt(public.claim_cover_copy(), 'web/t258-a.jpg', 'the next run gets another');
select isnt(public.claim_cover_copy(), null, 'and another');
select is(public.claim_cover_copy(), null, 'until none is due');
update public.cover_copy_queue set attempts = 4, next_try_at = now() where path = 'web/t258-a.jpg';
select is(public.claim_cover_copy(), null, 'after four tries it is given up');
select is((select count(*) from public.cover_copy_queue where path = 'web/t258-a.jpg'), 0::bigint, 'and leaves the queue');

-- The backfill.
select results_eq($$ select path from public.covers_without_copies() where path like '%t258%' $$,
  array['photo/me/t258-d.jpg', 'web/t258-a.jpg', 'web/t258-b.png'], 'the backfill finds each photo without copies, once');
select results_eq($$ select path from public.covers_without_copies('web/t258-a.jpg', 1) $$, array['web/t258-b.png'], 'and goes on after the last one');

-- Nothing here is for clients.
select ok(
  not has_table_privilege('authenticated', 'public.cover_copy_queue', 'select')
  and not has_table_privilege('anon', 'public.cover_copy_queue', 'insert')
  and not exists (
    select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['public.claim_cover_copy()', 'public.covers_without_copies(text, integer)',
      'public.cover_needs_copies(text)', 'public.cover_copy_path(text)', 'public.queue_cover_copies()']) f
    where has_function_privilege(r, f, 'execute')),
  'cooks can''t read the queue or call its functions');
select is((select count(*) from cron.job where jobname = 'pinch-make-cover-copies' and command like '%call_edge_function%'), 1::bigint, 'the job is scheduled');

select * from finish();
rollback;
