begin;

create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, '', now(), '{}', '{}', now(), now()
from (values
  ('25200000-0000-4000-8000-0000000000a1', 'ra-cook@pinch.invalid'),
  ('25200000-0000-4000-8000-0000000000a2', 'ra-other@pinch.invalid'),
  ('25200000-0000-4000-8000-0000000000a3', 'ra-admin@pinch.invalid')
) as u(id, email);
update public.profiles set is_admin = true where id = '25200000-0000-4000-8000-0000000000a3';
delete from public.failed_imports;

create function pg_temp.fail(p_key text, p_who text default 'a1', p_code text default 'site_busy') returns void language sql as $$
  select public.record_failed_import(('25200000-0000-4000-8000-0000000000' || p_who)::uuid, p_key, 'https://www.x.example/' || p_key, 'web', p_code, 'boom', 'he')
$$;
create function pg_temp.case_id(p_key text) returns uuid language sql security definer as $$
  select id from public.failed_imports where link_key = p_key order by user_id limit 1
$$;
grant execute on function pg_temp.case_id(text) to authenticated, service_role;
create function pg_temp.words() returns jsonb language sql as $$
  select '{"en":{"title":"Here","body":"Your cake","primaryLabel":"Open"},"he":{"title":"הנה","body":"העוגה","primaryLabel":"לפתוח"}}'::jsonb
$$;
grant execute on function pg_temp.words() to authenticated, service_role;
create function pg_temp.prepare(p_key text) returns void language sql as $$
  update public.failed_imports
  set agent_state = 'prepared', proposal_from = 'https://author.example/cake',
      proposal = '{"title":"Cake","ingredients":[{"name":"flour","quantity":1,"unit":"cup"}],"instructions":[{"step":1,"text":"Mix."}],
        "servings":4,"platform":"web","extraction_source":"web","tags":["cake"],"calories":900,"source_language":"en",
        "user_id":"25200000-0000-4000-8000-0000000000a2","is_favorite":true}'
  where link_key = p_key
$$;

-- Taking cases ----------------------------------------------------------------------
select pg_temp.fail('mine', 'a3');
select is_empty($$ select * from public.claim_failed_import(20, 1) $$, 'an admin''s own failures are left alone');
select pg_temp.fail('one');
select results_eq(
  $$ select url, failure_code, runs from public.claim_failed_import(20, 1) $$,
  $$ values ('https://www.x.example/one'::text, 'site_busy'::text, 1) $$, 'the agent takes a new case'
);
select is_empty($$ select * from public.claim_failed_import(20, 1) $$, 'and nobody else gets it while it works');
update public.failed_imports set agent_started_at = now() - interval '20 minutes' where link_key = 'one';
select is((select runs from public.claim_failed_import(20, 1)), 2, 'a run that died is taken once more');
update public.failed_imports set agent_started_at = now() - interval '20 minutes' where link_key = 'one';
select is_empty($$ select * from public.claim_failed_import(20, 1) $$, 'but not a third time');
select is((select agent_state || ' ' || agent_finding from public.failed_imports where link_key = 'one'), 'needs_you bug', 'then it goes to the admin');

select pg_temp.fail('two');
select is_empty($$ select * from public.claim_failed_import(1, 1) $$, 'no more cases than the day allows');
update public.failed_imports set agent_cost_usd = 1.2 where link_key = 'one';
select is_empty($$ select * from public.claim_failed_import(20, 1) $$, 'and no more money');
update public.failed_imports set agent_cost_usd = 0, agent_next_at = now() + interval '1 hour' where link_key in ('one', 'two');
select is_empty($$ select * from public.claim_failed_import(20, 1) $$, 'one to be looked at later waits');
update public.failed_imports set status = 'worked', agent_next_at = now() where link_key = 'two';
select is_empty($$ select * from public.claim_failed_import(20, 1) $$, 'a cook who got the recipe needs no agent');
select pg_temp.fail('two');
select is((select runs from public.claim_failed_import(20, 1)), 1, 'unless it fails again');

-- Several cooks, one problem --------------------------------------------------------
select pg_temp.fail('three', 'a2');
select pg_temp.fail('other-reason', 'a2', 'site_blocked');
select is(public.failed_import_same_cooks(pg_temp.case_id('one')), 2, 'cooks with the same site and reason are counted, admins are not');
select is(public.failed_import_same_cooks(pg_temp.case_id('other-reason')), 1, 'another reason is another problem');

-- The agent cannot send ---------------------------------------------------------------
select pg_temp.prepare('one');
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select throws_ok(
  $$ select public.admin_send_failed_import(pg_temp.case_id('one'), gen_random_uuid(), pg_temp.words()) $$,
  '42501', null, 'the service key cannot send'
);
select throws_ok($$ select public.admin_take_failed_import_proposal(pg_temp.case_id('one')) $$, '42501', null, 'or take a proposal');
reset role;
select is(
  (select count(*)::int from public.recipes where user_id = '25200000-0000-4000-8000-0000000000a1'), 0, 'a prepared recipe is not in the cook''s Library'
);

select is((select count(*)::int from public.failed_imports_to_alert()), 1, 'the admin is told about a case the agent is done with');
update public.failed_imports set alerted_at = now() where link_key = 'one';
select is((select count(*)::int from public.failed_imports_to_alert()), 0, 'once');

-- Who can reach it ----------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.claim_failed_import(integer,numeric)', 'execute'), 'users cannot take cases');
select ok(not has_function_privilege('authenticated', 'public.failed_import_followups(integer)', 'execute'), 'or read who gets an email');
select ok(not has_function_privilege('authenticated', 'public.failed_imports_to_alert(integer)', 'execute'), 'or the alerts');
select ok(not has_function_privilege('anon', 'public.admin_take_failed_import_proposal(uuid)', 'execute'), 'signed-out callers cannot take a proposal');
select ok(not has_function_privilege('anon', 'public.admin_send_failed_import(uuid,uuid,jsonb,boolean)', 'execute'), 'or send');
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"25200000-0000-4000-8000-0000000000a1"}';
select throws_ok($$ select public.admin_take_failed_import_proposal(pg_temp.case_id('one')) $$, '42501', 'admin_only', 'a cook cannot take one');
select throws_ok($$ select public.admin_retry_failed_import(pg_temp.case_id('one')) $$, '42501', 'admin_only', 'or ask for another look');

-- The admin takes the proposal and sends it ------------------------------------------------
set local request.jwt.claims = '{"role":"authenticated","sub":"25200000-0000-4000-8000-0000000000a3"}';
select ok(
  (select c->'proposal'->>'title' = 'Cake' and c->>'agent_state' = 'prepared' and (c->>'same_cooks')::int = 2
   from jsonb_array_elements(public.admin_failed_imports()) c where c->>'id' = pg_temp.case_id('one')::text),
  'the admin sees the prepared recipe'
);
select is(
  public.admin_take_failed_import_proposal(pg_temp.case_id('one')),
  public.admin_take_failed_import_proposal(pg_temp.case_id('one')), 'taking it twice gives one recipe'
);
reset role;
select results_eq(
  $$ select user_id, title, original_url, extraction_status, is_favorite from public.recipes where title = 'Cake' and user_id::text like '25200000%' $$,
  $$ values ('25200000-0000-4000-8000-0000000000a3'::uuid, 'Cake'::text, 'https://author.example/cake'::text, 'full'::text, false) $$,
  'it is the admin''s, whatever else the proposal says, with the page it came from'
);
set local role authenticated;
select lives_ok(
  $$ select public.admin_send_failed_import(pg_temp.case_id('one'), public.admin_take_failed_import_proposal(pg_temp.case_id('one')), pg_temp.words(), true) $$,
  'and is sent the usual way'
);
select throws_ok($$ select public.admin_take_failed_import_proposal(pg_temp.case_id('one')) $$, '55000', 'case_closed', 'a sent case has nothing left to take');
select throws_ok($$ select public.admin_retry_failed_import(pg_temp.case_id('one')) $$, '55000', 'case_closed', 'or to look at');
reset role;

-- The follow-up email -----------------------------------------------------------------------
select is_empty($$ select * from public.failed_import_followups() $$, 'no email on the first day');
update public.failed_imports set closed_at = now() - interval '25 hours' where link_key = 'one';
select results_eq(
  $$ select email, language, content from public.failed_import_followups() $$,
  $$ values ('ra-cook@pinch.invalid'::text, 'he'::text, pg_temp.words()) $$, 'after a day the approved words are due'
);
update public.profiles set email_opt_out = true where id = '25200000-0000-4000-8000-0000000000a1';
select is_empty($$ select * from public.failed_import_followups() $$, 'not to a cook who turned such emails off');
update public.profiles set email_opt_out = false where id = '25200000-0000-4000-8000-0000000000a1';
update public.failed_imports set email_if_unseen = false where link_key = 'one';
select is_empty($$ select * from public.failed_import_followups() $$, 'not when the admin left the email out');
update public.failed_imports set email_if_unseen = true where link_key = 'one';
insert into public.email_sends (kind, dedupe_key) values ('recovered', pg_temp.case_id('one')::text);
select is_empty($$ select * from public.failed_import_followups() $$, 'not twice');
delete from public.email_sends where kind = 'recovered';
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"25200000-0000-4000-8000-0000000000a1"}';
select public.record_in_app_message_event(
  (select m.id from public.get_in_app_messages('ios', '1.0.13', 'he') m where m.content = pg_temp.words()), 'seen');
reset role;
select is_empty($$ select * from public.failed_import_followups() $$, 'not once they have seen the message');

-- Another look --------------------------------------------------------------------------------
select pg_temp.prepare('two');
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"25200000-0000-4000-8000-0000000000a3"}';
select lives_ok($$ select public.admin_retry_failed_import(pg_temp.case_id('two')) $$, 'an admin can ask for another look');
reset role;
select ok(
  (select agent_state = 'waiting' and proposal is null and agent_runs = 0 from public.failed_imports where link_key = 'two'), 'which starts over'
);
select is((select count(*)::int from cron.job where jobname = 'pinch-recover-imports'), 1, 'the agent runs from a job');

select * from finish();
rollback;
