-- Bugs in our own code that the recovery agent ran into (PIN-251, part 3, ADR 056). A GitHub job takes them one at a
-- time, a coding agent writes a fix, and a person merges the pull request.
--
-- The repository is public, so a report holds only what may be read by anyone: the platform, the kind of error and
-- where in our code it broke (_shared/recovery/bugReport.ts). Never the link, the post's text or the cook.

create table public.import_bugs (
  id uuid primary key default gen_random_uuid(),
  -- The kind of error and the function it broke in, so the same bug from many links is one row.
  fingerprint text not null unique check (char_length(fingerprint) between 1 and 300),
  report jsonb not null check (jsonb_typeof(report) = 'object' and pg_column_size(report) < 8000),
  seen integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- new; working: the job has it; proposed: there is a pull request; cannot: a person has to look.
  state text not null default 'new' check (state in ('new', 'working', 'proposed', 'cannot')),
  attempts integer not null default 0,
  taken_at timestamptz,
  closed_at timestamptz,
  pr_url text check (pr_url ~ '^https://github\.com/[\w.-]+/[\w.-]+/pull/\d+$'),
  note text check (char_length(note) <= 500)
);

comment on table public.import_bugs is
  'PIN-251: bugs in our code found by failed imports, for the agent that fixes them. Holds no link, post text or cook.';

alter table public.import_bugs enable row level security;
revoke all on public.import_bugs from public, anon, authenticated;
grant select, insert, update, delete on public.import_bugs to service_role;

alter table public.failed_imports
  add column bug_id uuid references public.import_bugs(id) on delete set null;
create index failed_imports_bug_idx on public.failed_imports (bug_id) where bug_id is not null;

-- Files a bug, or counts it again. One that comes back two weeks after it was closed is new again: the fix didn't hold,
-- or wasn't merged.
create function public.record_import_bug(p_case_id uuid, p_fingerprint text, p_report jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into import_bugs as b (fingerprint, report)
  values (p_fingerprint, p_report)
  on conflict (fingerprint) do update
    set seen = b.seen + 1,
        last_seen_at = now(),
        report = excluded.report,
        state = case when b.closed_at < now() - interval '14 days' then 'new' else b.state end,
        attempts = case when b.closed_at < now() - interval '14 days' then 0 else b.attempts end,
        pr_url = case when b.closed_at < now() - interval '14 days' then null else b.pr_url end,
        note = case when b.closed_at < now() - interval '14 days' then null else b.note end,
        closed_at = case when b.closed_at < now() - interval '14 days' then null else b.closed_at end
  returning b.id into v_id;
  update failed_imports set bug_id = v_id where id = p_case_id;
  return v_id;
end;
$$;

-- The next bug to fix, or none when the day's limit is reached. A job that died gives its bug back after two hours,
-- once.
create function public.take_import_bug(p_daily integer)
returns table (id uuid, report jsonb, seen integer)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  update import_bugs b
  set state = 'cannot', note = 'The job stopped twice without an answer.', closed_at = now()
  where b.state = 'working' and b.attempts >= 2 and b.taken_at < now() - interval '2 hours';

  if (select count(*) >= p_daily from import_bugs b where b.taken_at > now() - interval '24 hours') then
    return;
  end if;

  return query
  update import_bugs b
  set state = 'working', attempts = b.attempts + 1, taken_at = now()
  where b.id = (
    select n.id from import_bugs n
    where n.state = 'new' or (n.state = 'working' and n.taken_at < now() - interval '2 hours')
    order by n.seen desc, n.first_seen_at, n.id
    limit 1
    for update skip locked
  )
  returning b.id, b.report, b.seen;
end;
$$;

-- What became of a bug. "failed" (the job broke, not the bug's fault) gives it one more try. False when the bug isn't
-- being worked on, so a late answer changes nothing.
create function public.close_import_bug(p_id uuid, p_outcome text, p_pr_url text default null, p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state text;
begin
  if p_outcome not in ('proposed', 'cannot', 'failed') or (p_outcome = 'proposed' and p_pr_url is null) then
    raise exception 'invalid_outcome' using errcode = '22023';
  end if;
  update import_bugs b
  set state = case when p_outcome = 'failed' then case when b.attempts < 2 then 'new' else 'cannot' end else p_outcome end,
      pr_url = case when p_outcome = 'proposed' then p_pr_url end,
      note = left(p_note, 500)
  where b.id = p_id and b.state = 'working'
  returning b.state into v_state;
  if not found then
    return false;
  end if;
  update import_bugs set closed_at = now() where id = p_id and v_state <> 'new';
  return true;
end;
$$;

revoke all on function public.record_import_bug(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.take_import_bug(integer) from public, anon, authenticated;
revoke all on function public.close_import_bug(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.record_import_bug(uuid, text, jsonb) to service_role;
grant execute on function public.take_import_bug(integer) to service_role;
grant execute on function public.close_import_bug(uuid, text, text, text) to service_role;

-- As in 20261228210000, with what became of the bug behind a case.
create or replace function public.admin_failed_imports(p_open boolean default true, p_include_admins boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(to_jsonb(c) order by c.last_failed_at desc, c.id), '[]'::jsonb)
    from (
      select
        f.id, f.user_id, p.email, p.is_admin, f.url, f.platform, f.failure_code, f.error_message, f.language,
        f.tries, f.first_failed_at, f.last_failed_at, f.status, f.closed_at,
        f.recipe_id, r.title as recipe_title,
        f.message_id, m.first_seen_at as seen_at, m.clicked_at,
        f.agent_state, f.agent_finding, f.proposal_from, f.proposal_reason,
        case when f.status = 'open' then f.proposal end as proposal,
        case when f.status = 'open' then failed_import_same_cooks(f.id) end as same_cooks,
        (select e.sent_at from email_sends e where e.kind = 'recovered' and e.dedupe_key = f.id::text) as emailed_at,
        b.state as bug_state, b.pr_url as bug_pr_url, b.note as bug_note
      from failed_imports f
      join profiles p on p.id = f.user_id
      left join recipes r on r.id = f.recipe_id
      left join import_bugs b on b.id = f.bug_id
      left join in_app_message_receipts m on m.message_id = f.message_id and m.user_id = f.user_id
      where (f.status = 'open') = coalesce(p_open, true)
        and (coalesce(p_include_admins, false) or not p.is_admin)
      order by f.last_failed_at desc, f.id
      limit 200
    ) c
  );
end;
$$;