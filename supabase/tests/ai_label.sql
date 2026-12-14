begin;

create extension if not exists pgtap with schema extensions;
select plan(6);

-- PIN-227 (migration 20261215100000_ai_label): a recipe saved from the Hub takes the card's AI label.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000a1001',
        'authenticated', 'authenticated', 'ai-label@pinch.invalid', '', now(), '{}', '{}', now(), now());
insert into public.profiles (id, email) values ('10000000-0000-4000-8000-0000000a1001', 'ai-label@pinch.invalid')
on conflict (id) do nothing;

insert into public.recipe_cards (id, canonical_key, canonical_url, original_url, platform, title, ingredients, instructions, servings, extraction_status, ai_label)
values
  ('30000000-0000-4000-8000-0000000a1001', 'tiktok:7700000000000000001', 'https://www.tiktok.com/video/7700000000000000001',
   'https://www.tiktok.com/video/7700000000000000001', 'tiktok', 'Glass cake', '[{"name":"leek","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil it."}]', 2, 'full', 'tiktok'),
  ('30000000-0000-4000-8000-0000000a1002', 'tiktok:7700000000000000002', 'https://www.tiktok.com/video/7700000000000000002',
   'https://www.tiktok.com/video/7700000000000000002', 'tiktok', 'Soup', '[{"name":"leek","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil it."}]', 2, 'full', null);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000a1001","role":"authenticated"}', true);

-- In its own statement: a statement doesn't see the rows its functions add.
create temp table claimed as
select public.claim_recipe_card('30000000-0000-4000-8000-0000000a1001') as labelled,
       public.claim_recipe_card('30000000-0000-4000-8000-0000000a1002') as unlabelled;

select is((select ai_label from public.recipes where id = (select labelled from claimed)),
  'tiktok', 'a copy from the Hub takes the label');
select is((select ai_label from public.recipes where id = (select unlabelled from claimed)),
  null, 'and has none when the card has none');

insert into public.recipes (id, user_id, title, platform, original_url, ingredients, instructions, ai_label)
values ('20000000-0000-4000-8000-0000000a1001', '10000000-0000-4000-8000-0000000a1001', 'Reel', 'instagram',
        'https://www.instagram.com/reel/AbCdEfGhIjK/', '[{"name":"leek","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil it."}]', 'instagram');
select is((select ai_label from public.recipes where id = '20000000-0000-4000-8000-0000000a1001'), 'instagram',
  'a label saved with the recipe stays');

insert into public.recipes (id, user_id, title, ingredients, instructions)
values ('20000000-0000-4000-8000-0000000a1002', '10000000-0000-4000-8000-0000000a1001', 'Written', '[{"name":"leek","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil it."}]');
select is((select ai_label from public.recipes where id = '20000000-0000-4000-8000-0000000a1002'), null,
  'a written recipe has none');

select throws_ok(
  $$ update public.recipes set ai_label = 'facebook' where id = '20000000-0000-4000-8000-0000000a1002' $$,
  '23514', null, 'only platforms we can read a label from');
select lives_ok(
  $$ update public.recipes set ai_label = null where id = '20000000-0000-4000-8000-0000000a1001' $$,
  'no label is always allowed');

select * from finish();
rollback;
