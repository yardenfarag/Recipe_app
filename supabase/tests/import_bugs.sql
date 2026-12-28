begin;

create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, '', now(), '{}', '{}', now(), now()
from (values
  ('25300000-0000-4000-8000-0000000000a1', 'ib-cook@pinch.invalid'),
  ('25300000-0000-4000-8000-0000000000a3', 'ib-admin@pinch.invalid')
) as u(id, email);
update public.profiles set is_admin = true where id = '25300000-0000-4000-8000-0000000000a3';
delete from public.failed_imports;
delete from public.import_bugs;

select public.record_failed_import('25300000-0000-4000-8000-0000000000a1', 'one', 'https://x.example/one', 'web', 'try_again', 'boom', 'en');
create function pg_temp.case_id() returns uuid language sql security definer as $$ select id from public.failed_imports where link_key = 'one' $$;
create function pg_temp.file_bug(p_name text) returns uuid language sql as $$
  select public.record_import_bug(pg_temp.case_id(), p_name, jsonb_build_object('kind', 'TypeError', 'frames', jsonb_build_array(p_name)))
$$;
create function pg_temp.bug(p_name text) returns public.import_bugs language sql as $$ select b from public.import_bugs b where b.fingerprint = p_name $$;

-- Filing ------------------------------------------------------------------------------
select is(pg_temp.file_bug('a'), pg_temp.file_bug('a'), 'the same bug is one row');
select is((pg_temp.bug('a')).seen, 2, 'counted each time');
select is((select bug_id from public.failed_imports where link_key = 'one'), (pg_temp.bug('a')).id, 'and the case points to it');

-- Taking ------------------------------------------------------------------------------
select pg_temp.file_bug('b');
select results_eq($$ select report->'frames'->>0, seen from public.take_import_bug(3) $$, $$ values ('a'::text, 2) $$, 'the most common bug goes first');
select is((select report->'frames'->>0 from public.take_import_bug(3)), 'b', 'then the next');
select is_empty($$ select * from public.take_import_bug(3) $$, 'and nothing twice');
select pg_temp.file_bug('c');
update public.import_bugs set first_seen_at = now() + interval '1 minute' where fingerprint = 'c';
select is_empty($$ select * from public.take_import_bug(2) $$, 'no more than the day allows');

-- Answers ------------------------------------------------------------------------------
select throws_ok($$ select public.close_import_bug((pg_temp.bug('a')).id, 'proposed') $$, '22023', 'invalid_outcome', 'a fix needs its pull request');
select throws_ok(
  $$ select public.close_import_bug((pg_temp.bug('a')).id, 'proposed', 'https://evil.example/pull/1') $$, '23514', null, 'on GitHub'
);
select ok(public.close_import_bug((pg_temp.bug('a')).id, 'proposed', 'https://github.com/yardenfarag/Recipe_app/pull/9'), 'a fix is written down');
select ok(not public.close_import_bug((pg_temp.bug('a')).id, 'cannot'), 'a second answer changes nothing');
select is((pg_temp.bug('a')).state, 'proposed', 'and the first one stays');
select ok(public.close_import_bug((pg_temp.bug('b')).id, 'failed'), 'a job that broke');
select is((pg_temp.bug('b')).state, 'new', 'gives its bug one more try');
update public.import_bugs set taken_at = now() - interval '2 days';
select is((select id from public.take_import_bug(3)), (pg_temp.bug('b')).id, 'which it gets');
select public.close_import_bug((pg_temp.bug('b')).id, 'failed', null, 'why');
select is((pg_temp.bug('b')).state || ' ' || (pg_temp.bug('b')).note, 'cannot why', 'and then it goes to a person');

-- A job that died -------------------------------------------------------------------------
select is((select id from public.take_import_bug(3)), (pg_temp.bug('c')).id, 'c is taken');
update public.import_bugs set taken_at = now() - interval '3 hours' where fingerprint = 'c';
select is((select id from public.take_import_bug(3)), (pg_temp.bug('c')).id, 'and once more after its job died');
update public.import_bugs set taken_at = now() - interval '3 hours' where fingerprint = 'c';
select is_empty($$ select * from public.take_import_bug(5) $$, 'but not a third time');
select is((pg_temp.bug('c')).state, 'cannot', 'a person looks at it');

-- Coming back ------------------------------------------------------------------------------
select pg_temp.file_bug('a');
select is((pg_temp.bug('a')).state, 'proposed', 'a bug seen again while its fix waits stays closed');
update public.import_bugs set closed_at = now() - interval '15 days' where fingerprint = 'a';
select pg_temp.file_bug('a');
select ok((pg_temp.bug('a')).state = 'new' and (pg_temp.bug('a')).pr_url is null, 'two weeks later it is new again');

-- Who can reach it ----------------------------------------------------------------------------
select ok(not has_table_privilege('authenticated', 'public.import_bugs', 'select'), 'users cannot read bugs');
select ok(not has_function_privilege('authenticated', 'public.record_import_bug(uuid,text,jsonb)', 'execute'), 'or file one');
select ok(not has_function_privilege('anon', 'public.take_import_bug(integer)', 'execute'), 'signed-out callers cannot take one');
select ok(not has_function_privilege('anon', 'public.close_import_bug(uuid,text,text,text)', 'execute'), 'or answer');
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"25300000-0000-4000-8000-0000000000a3"}';
select is((select c->>'bug_state' from jsonb_array_elements(public.admin_failed_imports()) c), 'new', 'the admin sees where the fix is');
reset role;

select * from finish();
rollback;
