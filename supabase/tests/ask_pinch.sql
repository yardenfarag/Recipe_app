begin;

create extension if not exists pgtap with schema extensions;
select plan(5);

-- PIN-65 (migration 20261220130000_ask_pinch): reading an ask has its own daily cap, and recipes keep their sources.

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000a5001',
        'authenticated', 'authenticated', 'ask-pinch@pinch.invalid', '', now(), '{}', '{}', now(), now());
insert into public.profiles (id, email) values ('10000000-0000-4000-8000-0000000a5001', 'ask-pinch@pinch.invalid')
on conflict (id) do nothing;

select is(public.reserve_daily_ai_usage('10000000-0000-4000-8000-0000000a5001', 'ask_read', current_date, 1), 1,
          'ask_read is a daily-capped action');
select is(public.reserve_daily_ai_usage('10000000-0000-4000-8000-0000000a5001', 'ask_read', current_date, 1), -1,
          'and stops at its limit');

insert into public.recipes (id, user_id, title, ingredients, instructions, extraction_source, inspired_by)
values ('20000000-0000-4000-8000-0000000a5001', '10000000-0000-4000-8000-0000000a5001', 'Shakshuka',
        '[{"name":"eggs","quantity":4,"unit":""}]', '[{"step":1,"text":"Cook it."}]', 'invented',
        '[{"site":"example.co.il","url":"https://example.co.il/shakshuka"}]');
select is((select inspired_by->0->>'site' from public.recipes where id = '20000000-0000-4000-8000-0000000a5001'),
          'example.co.il', 'an Ask recipe keeps the sites it was written from');

select throws_ok(
  $$ update public.recipes set inspired_by = '{"site":"a"}' where id = '20000000-0000-4000-8000-0000000a5001' $$,
  '23514', null, 'sources are a list');
select throws_ok(
  $$ update public.recipes set inspired_by = '[{},{},{},{}]' where id = '20000000-0000-4000-8000-0000000a5001' $$,
  '23514', null, 'of at most 3');

select * from finish();
rollback;
