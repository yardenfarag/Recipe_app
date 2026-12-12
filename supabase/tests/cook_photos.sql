-- PIN-193, part 2: a cook's photo shows on the recipe, only its owner sees it, and a client may write only the verdict.
begin;

create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000d01',
   'authenticated', 'authenticated', 'photos-one@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000d02',
   'authenticated', 'authenticated', 'photos-two@pinch.invalid', '', now(), '{}', '{}', now(), now());

insert into public.recipes (id, user_id, title, platform, image_url, ingredients, instructions)
values ('20000000-0000-4000-8000-000000000d01', '10000000-0000-4000-8000-000000000d01', 'Shakshuka', 'web',
        'https://x.invalid/original.jpg', '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Poach"}]');
update public.recipes set last_cooked_at = '2026-12-01T18:00:00Z' where id = '20000000-0000-4000-8000-000000000d01';
update public.recipes set last_cooked_at = '2026-12-05T18:00:00Z' where id = '20000000-0000-4000-8000-000000000d01';

-- What the cook-photo function writes, with the service role.
set local role service_role;
update public.recipe_cooks set photo_url = 'https://x.invalid/first.jpg'
where recipe_id = '20000000-0000-4000-8000-000000000d01' and cooked_at = '2026-12-01T18:00:00Z';
select is(
  (select cook_photo_url from public.recipes where id = '20000000-0000-4000-8000-000000000d01'),
  'https://x.invalid/first.jpg', 'a photo on a cook shows on its recipe'
);
select is(
  (select image_url from public.recipes where id = '20000000-0000-4000-8000-000000000d01'),
  'https://x.invalid/original.jpg', 'and leaves the recipe''s own picture alone'
);
select is(
  (select cook_photo_is_cover from public.recipes where id = '20000000-0000-4000-8000-000000000d01'),
  false, 'it is not the cover until the cook says so'
);

update public.recipe_cooks set photo_url = 'https://x.invalid/second.jpg'
where recipe_id = '20000000-0000-4000-8000-000000000d01' and cooked_at = '2026-12-05T18:00:00Z';
select is(
  (select cook_photo_url from public.recipes where id = '20000000-0000-4000-8000-000000000d01'),
  'https://x.invalid/second.jpg', 'the latest cook''s photo wins'
);

update public.recipe_cooks set photo_url = 'https://x.invalid/first-again.jpg'
where recipe_id = '20000000-0000-4000-8000-000000000d01' and cooked_at = '2026-12-01T18:00:00Z';
select is(
  (select cook_photo_url from public.recipes where id = '20000000-0000-4000-8000-000000000d01'),
  'https://x.invalid/second.jpg', 'also when an older cook''s photo changes later'
);

-- The owner.
reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000d01"}';

update public.recipes set cook_photo_is_cover = true where id = '20000000-0000-4000-8000-000000000d01';
select is(
  (select cook_photo_is_cover from public.recipes where id = '20000000-0000-4000-8000-000000000d01'),
  true, 'the owner can use it as the cover'
);

update public.recipe_cooks set verdict = 'up' where cooked_at = '2026-12-05T18:00:00Z';
select is(
  (select verdict from public.recipe_cooks where cooked_at = '2026-12-05T18:00:00Z'),
  'up', 'the owner can say how it turned out'
);
select throws_ok(
  $$ update public.recipe_cooks set verdict = 'five stars' $$,
  '23514', null, 'only the known answers'
);
select throws_ok(
  $$ update public.recipe_cooks set photo_url = 'https://evil.invalid/x.jpg' $$,
  '42501', null, 'a client cannot set the photo of a cook'
);
select throws_ok(
  $$ update public.recipe_cooks set cooked_at = now() $$,
  '42501', null, 'or its time'
);
select throws_ok(
  $$ update public.recipe_cooks set user_id = '10000000-0000-4000-8000-000000000d02' $$,
  '42501', null, 'or whose it is'
);

-- Someone else.
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-000000000d02"}';
select is((select count(*)::int from public.recipe_cooks where photo_url is not null), 0, 'another user sees no photos');
update public.recipe_cooks set verdict = 'down';
reset role;
select is(
  (select count(*)::int from public.recipe_cooks where verdict = 'down'),
  0, 'and cannot answer for them'
);

-- Removing photos, newest first.
set local role service_role;
update public.recipe_cooks set photo_url = null
where recipe_id = '20000000-0000-4000-8000-000000000d01' and cooked_at = '2026-12-05T18:00:00Z';
select is(
  (select cook_photo_url from public.recipes where id = '20000000-0000-4000-8000-000000000d01'),
  'https://x.invalid/first-again.jpg', 'removing the latest photo shows the one before'
);
update public.recipe_cooks set photo_url = null
where recipe_id = '20000000-0000-4000-8000-000000000d01';
select is(
  (select cook_photo_url from public.recipes where id = '20000000-0000-4000-8000-000000000d01'),
  null, 'removing the last one leaves none'
);
select is(
  (select cook_photo_is_cover from public.recipes where id = '20000000-0000-4000-8000-000000000d01'),
  false, 'and the recipe''s own picture is the cover again'
);

reset role;
select * from finish();
rollback;
