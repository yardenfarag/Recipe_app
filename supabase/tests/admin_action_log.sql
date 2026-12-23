-- admin_action_log (the admin Logs page), and "last active" in admin_dashboard counting any use of the app.
begin;

create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000c1',
   'authenticated', 'authenticated', 'log-cook@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000c2',
   'authenticated', 'authenticated', 'log-reader@pinch.invalid', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-0000000000c9',
   'authenticated', 'authenticated', 'log-admin@pinch.invalid', '', now(), '{}', '{}', now(), now());

update public.profiles set created_at = now() - interval '60 days'
where id::text like '10000000-0000-4000-8000-0000000000c_';
update public.profiles set is_admin = true where id = '10000000-0000-4000-8000-0000000000c9';

insert into public.recipes (id, user_id, title, ingredients, instructions, created_at) values
  ('20000000-0000-4000-8000-0000000000c1', '10000000-0000-4000-8000-0000000000c1', 'Log test soup', '[{"name":"egg","quantity":1,"unit":""}]', '[{"step":1,"text":"Boil"}]', now() - interval '50 days');

insert into public.ai_usage_events
  (id, user_id, guest_install_id, action, status, platform, extraction_source, total_cost_usd, tokens_charged, duration_ms, error_message, metadata, created_at)
values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-0000000000c1', null, 'extract', 'full', 'tiktok', 'video',
   0.02, 1, 9000, null, '{}', now()),
  -- What the server did by itself after that extraction, and a food check that let it through.
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-0000000000c1', null, 'hub_publish', 'published', 'tiktok', null,
   0, 0, 10, null, '{}', now() - interval '9 minutes'),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-0000000000c1', null, 'content_gate', 'ok', 'tiktok', null,
   0, 0, 10, null, '{}', now() - interval '11 minutes'),
  -- A food check that stopped the import.
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-0000000000c1', null, 'content_gate', 'rejected', 'web', null,
   0, 0, 10, null, '{}', now() - interval '12 minutes'),
  -- Two at the same moment, to page between them.
  ('40000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-0000000000c1', null, 'remix', 'ok', null, null,
   0.01, 0, 4000, null, '{"variant":"vegan","recipe_id":"20000000-0000-4000-8000-0000000000c1"}', now() - interval '20 minutes'),
  ('40000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-0000000000c1', null, 'translate', 'failed', null, null,
   0, 0, 4000, 'model timed out', '{"targetLanguage":"he","recipe_id":"not-a-uuid"}', now() - interval '20 minutes'),
  ('40000000-0000-4000-8000-000000000007', null, 'install-log-guest', 'extract', 'full', 'youtube', 'captions',
   0.01, 0, 2000, null, '{}', now() - interval '30 minutes'),
  ('40000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-0000000000c9', null, 'invent', 'ok', null, null,
   0.01, 0, 2000, null, '{}', now() - interval '5 minutes'),
  ('40000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-0000000000c1', null, 'ask', 'ok', 'unknown', 'invented',
   0.05, 1, 45000, null, '{}', now() - interval '15 minutes'),
  ('40000000-0000-4000-8000-00000000000a', null, 'install-log-blocked', 'recipe_edit_check', 'blocked', 'unknown', null,
   0, 0, 300, null,
   '{"reasons":[{"field":"instructions","index":0,"code":"unsafe"}],"blocked_text":[{"field":"instructions","index":0,"text":"Add to crockpot"}]}',
   now() - interval '35 minutes');

insert into public.purchase_credit_grants (user_id, provider, event_id, transaction_id, product_id, credits, created_at) values
  ('10000000-0000-4000-8000-0000000000c1', 'polar', 'log-ev-1', 'log-tx-1', 'pinch_credits_10', 10, now() - interval '40 minutes');
insert into public.recipe_shares (token, created_by, source_recipe_id, snapshot, created_at) values
  ('log-share-token', '10000000-0000-4000-8000-0000000000c1', '20000000-0000-4000-8000-0000000000c1',
   '{"title":"Log test soup"}', now() - interval '50 minutes');

-- The app refused this one itself: no credits.
insert into public.product_events (user_id, name, properties, created_at) values
  ('10000000-0000-4000-8000-0000000000c1', 'import_out_of_credits', '{"mode":"extract","recipe_platform":"facebook"}', now() - interval '45 minutes');

-- The reader only opened the app: no AI run, product event or saved recipe.
insert into public.interaction_events (user_id, session_id, kind, name, platform, occurred_at) values
  ('10000000-0000-4000-8000-0000000000c2', '30000000-0000-4000-8000-0000000000c2', 'screen', '/recipe/[id]', 'ios', now());

select ok(
  not has_function_privilege('anon', 'public.admin_action_log(timestamptz, text, text, text[], boolean, boolean, int)', 'execute'),
  'anon cannot call admin_action_log'
);

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000000c1"}';
select throws_ok($$ select public.admin_action_log() $$, '42501', null, 'people cannot read the log');

set local request.jwt.claims = '{"role":"authenticated","sub":"10000000-0000-4000-8000-0000000000c9"}';

create temp table cook on commit drop as
select ord, r from jsonb_array_elements(public.admin_action_log(p_search => 'LOG-COOK@')->'rows') with ordinality as t(r, ord);

select is(
  (select array_agg(r->>'action' order by ord) from cook),
  array['extract', 'content_gate', 'ask', 'translate', 'remix', 'purchase', 'extract', 'share_recipe', 'signup'],
  'what the person did, newest first, without what the server did by itself'
);
select is((select r->>'status' from cook where r->>'action' = 'content_gate'), 'rejected', 'a food check that stopped an import is there');
select is((select r->>'title' from cook where r->>'action' = 'remix'), 'Log test soup', 'a remix names its recipe');
select is((select r->>'variant' from cook where r->>'action' = 'remix'), 'vegan', 'and what was asked for');
select is((select r->>'title' from cook where r->>'action' = 'translate'), null, 'a malformed recipe id is no title, not an error');
select is((select r->>'language' from cook where r->>'action' = 'translate'), 'he', 'a translation says which language');
select is((select r->>'message' from cook where r->>'action' = 'translate'), 'model timed out', 'a failure says why');
select is((select r->>'title' from cook where r->>'action' = 'share_recipe'), 'Log test soup', 'a share names its recipe');
select is((select r->>'platform' from cook where r->>'status' = 'insufficient_credits'), 'facebook', 'an import refused for credits says what it was');
select is((select r->>'detail' from cook where r->>'status' = 'insufficient_credits'), 'not started', 'and that it never started');
select is((select r->>'action' from cook where r->>'status' = 'insufficient_credits'), 'extract', 'and is listed with the extractions');
select is((select r->>'detail' from cook where r->>'action' = 'purchase'), '10 credits · polar', 'a purchase says what was bought');

select is(
  (select count(*)::int from jsonb_array_elements(public.admin_action_log(p_search => 'log-cook@', p_background => true)->'rows')),
  11, 'background steps are added when asked for'
);
select is(
  (select array_agg(r->>'action') from jsonb_array_elements(public.admin_action_log(p_search => 'log-cook@', p_actions => array['remix', 'purchase'])->'rows') r),
  array['remix', 'purchase'], 'only the chosen actions'
);
select is(
  (select r->>'guest_install_id' from jsonb_array_elements(public.admin_action_log(p_search => 'install-log-guest')->'rows') r),
  'install-log-guest', 'a guest is found by install id'
);
select is(
  (select r->'blocked' from jsonb_array_elements(public.admin_action_log(p_search => 'install-log-blocked')->'rows') r),
  '{"reasons":[{"field":"instructions","index":0,"code":"unsafe"}],"text":[{"field":"instructions","index":0,"text":"Add to crockpot"}]}'::jsonb,
  'a blocked save says why, and what the text was'
);
select is((select r->>'blocked' from cook where r->>'action' = 'remix'), null, 'nothing else has that');
select is(
  jsonb_array_length(public.admin_action_log(p_search => 'log-admin@')->'rows'), 0, 'admins are left out'
);
select is(
  jsonb_array_length(public.admin_action_log(p_search => 'log-admin@', p_include_admins => true)->'rows'), 2,
  'and shown when asked for'
);

-- Paging one row at a time gives every row once, also the two from the same moment.
create temp table paged (ord int, action text) on commit drop;
do $$
declare
  v_page jsonb;
  v_before timestamptz;
  v_key text;
  v_n int := 0;
begin
  loop
    v_page := public.admin_action_log(v_before, v_key, 'log-cook@', p_limit => 1);
    v_n := v_n + 1;
    insert into paged values (v_n, v_page->'rows'->0->>'action');
    exit when not (v_page->>'has_more')::boolean or v_n > 20;
    v_before := (v_page->>'next_before')::timestamptz;
    v_key := v_page->>'next_before_key';
  end loop;
end;
$$;
select is(
  (select array_agg(action order by ord) from paged),
  (select array_agg(r->>'action' order by ord) from cook),
  'paging gives the same list'
);

-- admin_dashboard ------------------------------------------------------------
create temp table dash on commit drop as select public.admin_dashboard(7, 'UTC', false) as d;
select ok(
  (select (p->>'last_active_at')::timestamptz > now() - interval '1 minute'
   from dash, jsonb_array_elements(d->'people') p where p->>'email' = 'log-reader@pinch.invalid'),
  'someone who only opened the app is active'
);
select cmp_ok(
  (select (d->'kpis'->'current'->>'active_users')::int from dash), '>=',
  2, 'and counts in active people'
);
select is(
  (select (d->'kpis'->'current'->>'active_users')::int from dash),
  (select count(*)::int from dash, jsonb_array_elements(d->'people') p
   where (p->>'last_active_at')::timestamptz >= (d->'range'->>'since')::timestamptz),
  'active people is the same number as the people active in the period'
);
select ok(
  (select (x->>'active_users')::int >= 2 from dash, jsonb_array_elements(d->'daily') x order by x->>'day' desc limit 1),
  'and in the daily count'
);

select * from finish();
rollback;
