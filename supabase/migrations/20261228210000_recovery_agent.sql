-- The recovery agent (PIN-251, part 2, ADR 055). Every hour recover-imports takes open failed imports, tries to get the
-- recipe, and leaves it here for an admin with what it found.
--
--   * The agent only prepares. What reaches a cook still goes through admin_send_failed_import, which needs a signed-in
--     admin. The service key has none, so the agent can't send, whatever it reads.
--   * Limits live in claim_failed_import: cases and dollars a day.
--   * The follow-up email repeats the words the admin approved, only when they ticked it, and only to a cook who takes
--     such emails and hasn't seen the message in a day.

alter table public.failed_imports
  -- waiting: to be looked at (again) from agent_next_at; working; prepared: a recipe is ready; needs_you: it found none.
  add column agent_state text not null default 'waiting'
    check (agent_state in ('waiting', 'working', 'prepared', 'needs_you')),
  add column agent_finding text check (agent_finding in ('needs_screenshots', 'incomplete', 'bug')),
  add column agent_runs integer not null default 0,
  add column agent_next_at timestamptz not null default now(),
  add column agent_started_at timestamptz,
  add column agent_cost_usd numeric(10, 6) not null default 0,
  -- The recipe as it would be saved, and the page it was read from when that isn't the cook's own link.
  add column proposal jsonb check (jsonb_typeof(proposal) = 'object' and pg_column_size(proposal) < 200000),
  add column proposal_from text check (char_length(proposal_from) <= 2048),
  add column proposal_reason text check (char_length(proposal_reason) <= 300),
  -- The admin's copy, made when they take the proposal.
  add column proposal_recipe_id uuid references public.recipes(id) on delete set null,
  add column alerted_at timestamptz,
  add column email_if_unseen boolean not null default false;

create index failed_imports_agent_idx on public.failed_imports (agent_next_at)
  where status = 'open' and agent_state in ('waiting', 'working');
create index failed_imports_proposal_recipe_idx on public.failed_imports (proposal_recipe_id)
  where proposal_recipe_id is not null;

alter table public.email_sends drop constraint if exists email_sends_kind_check;
alter table public.email_sends
  add constraint email_sends_kind_check check (kind in ('welcome', 'purchase', 'support', 'recovered'));

-- As in 20261228180000, and a case that opens again is looked at again.
create or replace function public.record_failed_import(
  p_user_id uuid,
  p_link_key text,
  p_url text,
  p_platform text,
  p_failure_code text,
  p_error_message text default null,
  p_language text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from failed_imports f where f.user_id = p_user_id and f.link_key = p_link_key)
    and (select count(*) from failed_imports f where f.user_id = p_user_id) >= 50 then
    return;
  end if;

  insert into failed_imports as f (user_id, link_key, url, platform, failure_code, error_message, language)
  values (p_user_id, p_link_key, p_url, p_platform, p_failure_code, left(p_error_message, 500), p_language)
  on conflict (user_id, link_key) do update
    set tries = f.tries + 1,
        last_failed_at = now(),
        url = excluded.url,
        failure_code = excluded.failure_code,
        error_message = excluded.error_message,
        language = coalesce(excluded.language, f.language),
        status = case when f.status = 'worked' then 'open' else f.status end,
        closed_at = case when f.status = 'worked' then null else f.closed_at end,
        agent_state = case when f.status = 'worked' then 'waiting' else f.agent_state end,
        agent_runs = case when f.status = 'worked' then 0 else f.agent_runs end,
        agent_next_at = case when f.status = 'worked' then now() else f.agent_next_at end;
end;
$$;

-- ── The agent ──────────────────────────────────────────────────────────────
-- Takes the next case, or none when the day's limits are reached. Two runs at once never get the same one. A run that
-- died (out of memory, a deploy) leaves its case "working": it is taken once more, and then handed to the admin.
create function public.claim_failed_import(p_daily_cases integer, p_daily_usd numeric)
returns table (id uuid, url text, platform text, failure_code text, runs integer, cost_usd numeric)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  update failed_imports f
  set agent_state = 'needs_you', agent_finding = 'bug'
  where f.status = 'open' and f.agent_state = 'working' and f.agent_runs >= 2
    and f.agent_started_at < now() - interval '15 minutes';

  if (
    select count(*) >= p_daily_cases or coalesce(sum(f.agent_cost_usd), 0) >= p_daily_usd
    from failed_imports f where f.agent_started_at > now() - interval '24 hours'
  ) then
    return;
  end if;

  return query
  update failed_imports f
  set agent_state = 'working', agent_runs = f.agent_runs + 1, agent_started_at = now()
  where f.id = (
    select c.id
    from failed_imports c
    join profiles p on p.id = c.user_id
    where c.status = 'open' and not p.is_admin
      and (
        (c.agent_state = 'waiting' and c.agent_next_at <= now())
        or (c.agent_state = 'working' and c.agent_started_at < now() - interval '15 minutes')
      )
    order by c.agent_next_at, c.id
    limit 1
    for update of c skip locked
  )
  returning f.id, f.url, f.platform, f.failure_code, f.agent_runs, f.agent_cost_usd;
end;
$$;

-- How many cooks hit the same problem in the last 7 days: same platform and reason, and for a website the same site.
create function public.failed_import_same_cooks(p_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(distinct o.user_id)::integer
  from failed_imports f
  join failed_imports o
    on o.platform = f.platform and o.failure_code = f.failure_code
    and o.last_failed_at > now() - interval '7 days'
    and (
      f.platform <> 'web'
      or lower(substring(o.url from '^https?://(?:www\.)?([^/?#:]+)')) = lower(substring(f.url from '^https?://(?:www\.)?([^/?#:]+)'))
    )
  join profiles p on p.id = o.user_id and not p.is_admin
  where f.id = p_id;
$$;

-- Cases the agent is done with that nobody was told about.
create function public.failed_imports_to_alert(p_limit integer default 10)
returns table (
  id uuid, url text, platform text, failure_code text, tries integer, agent_state text, agent_finding text,
  recipe_title text, same_cooks integer
)
language sql
stable
security definer
set search_path = public
as $$
  select f.id, f.url, f.platform, f.failure_code, f.tries, f.agent_state, f.agent_finding,
    f.proposal ->> 'title', failed_import_same_cooks(f.id)
  from failed_imports f
  join profiles p on p.id = f.user_id
  where f.status = 'open' and not p.is_admin and f.alerted_at is null and f.agent_state in ('prepared', 'needs_you')
  order by f.last_failed_at
  limit p_limit;
$$;

-- Messages not seen a day after they were sent, where the admin approved the email too.
create function public.failed_import_followups(p_limit integer default 20)
returns table (id uuid, user_id uuid, email text, language text, content jsonb, unsubscribe_token text)
language sql
stable
security definer
set search_path = public, auth
as $$
  select f.id, f.user_id, u.email::text, f.language, m.content, public.email_unsubscribe_token(f.user_id)
  from public.failed_imports f
  join auth.users u on u.id = f.user_id
  join public.profiles p on p.id = f.user_id
  join public.in_app_messages m on m.id = f.message_id and m.status = 'live'
  left join public.in_app_message_receipts s on s.message_id = f.message_id and s.user_id = f.user_id
  where f.status = 'sent' and f.email_if_unseen and f.recipe_id is not null
    and f.closed_at between now() - interval '7 days' and now() - interval '24 hours'
    and s.first_seen_at is null
    and coalesce(u.email, '') <> '' and u.email_confirmed_at is not null and u.deleted_at is null
    and not p.email_opt_out
    and not exists (select 1 from public.email_sends e where e.kind = 'recovered' and e.dedupe_key = f.id::text)
  order by f.closed_at
  limit p_limit;
$$;

revoke all on function public.claim_failed_import(integer, numeric) from public, anon, authenticated;
revoke all on function public.failed_import_same_cooks(uuid) from public, anon, authenticated;
revoke all on function public.failed_imports_to_alert(integer) from public, anon, authenticated;
revoke all on function public.failed_import_followups(integer) from public, anon, authenticated;
grant execute on function public.claim_failed_import(integer, numeric) to service_role;
grant execute on function public.failed_import_same_cooks(uuid) to service_role;
grant execute on function public.failed_imports_to_alert(integer) to service_role;
grant execute on function public.failed_import_followups(integer) to service_role;

-- ── Admins ─────────────────────────────────────────────────────────────────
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
        (select e.sent_at from email_sends e where e.kind = 'recovered' and e.dedupe_key = f.id::text) as emailed_at
      from failed_imports f
      join profiles p on p.id = f.user_id
      left join recipes r on r.id = f.recipe_id
      left join in_app_message_receipts m on m.message_id = f.message_id and m.user_id = f.user_id
      where (f.status = 'open') = coalesce(p_open, true)
        and (coalesce(p_include_admins, false) or not p.is_admin)
      order by f.last_failed_at desc, f.id
      limit 200
    ) c
  );
end;
$$;

-- Saves the prepared recipe to the admin's own Library, where they can correct it before sending it the usual way.
-- Taking it twice gives the same recipe.
create function public.admin_take_failed_import_proposal(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  v_case failed_imports;
  v_new recipes;
  v_recipe uuid;
begin
  if v_admin is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  select * into v_case from failed_imports where id = p_id for update;
  if not found then
    raise exception 'case_not_found' using errcode = 'P0002';
  end if;
  if v_case.status <> 'open' then
    raise exception 'case_closed' using errcode = '55000';
  end if;
  if v_case.proposal is null then
    raise exception 'recipe_not_found' using errcode = 'P0002';
  end if;

  select r.id into v_recipe from recipes r where r.id = v_case.proposal_recipe_id and r.user_id = v_admin;
  if found then
    return v_recipe;
  end if;

  v_new := jsonb_populate_record(null::recipes, v_case.proposal);
  insert into recipes (
    user_id, title, image_url, original_url, source_video_url, platform, ingredients, instructions, servings, pieces,
    estimated_time_minutes, calories, nutrition, cost_estimate, effort_level, extraction_status, extraction_source,
    calories_reasoning, time_reasoning, tags, missing_fields, appliances, ai_label, source_language
  )
  values (
    v_admin, v_new.title, v_new.image_url, coalesce(v_case.proposal_from, v_case.url), v_new.source_video_url,
    v_new.platform, v_new.ingredients, v_new.instructions, v_new.servings, v_new.pieces,
    v_new.estimated_time_minutes, v_new.calories, v_new.nutrition, v_new.cost_estimate, v_new.effort_level,
    'full', v_new.extraction_source, v_new.calories_reasoning, v_new.time_reasoning, coalesce(v_new.tags, '{}'),
    coalesce(v_new.missing_fields, '{}'), v_new.appliances, v_new.ai_label, coalesce(v_new.source_language, 'en')
  )
  returning recipes.id into v_recipe;
  update failed_imports set proposal_recipe_id = v_recipe where id = p_id;
  return v_recipe;
end;
$$;

-- Asks the agent to look again, for instance once a bug is fixed. The next hourly run takes it.
create function public.admin_retry_failed_import(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  update failed_imports
  set agent_state = 'waiting', agent_finding = null, agent_runs = 0, agent_next_at = now(),
      proposal = null, proposal_from = null, proposal_reason = null, proposal_recipe_id = null
  where id = p_id and status = 'open' and agent_state in ('prepared', 'needs_you');
  if not found then
    raise exception 'case_closed' using errcode = '55000';
  end if;
end;
$$;

revoke all on function public.admin_take_failed_import_proposal(uuid) from public, anon, authenticated;
revoke all on function public.admin_retry_failed_import(uuid) from public, anon, authenticated;
grant execute on function public.admin_take_failed_import_proposal(uuid) to authenticated;
grant execute on function public.admin_retry_failed_import(uuid) to authenticated;

-- admin_send_failed_import as in 20261228180000, with one more answer: whether the same words may go by email when the
-- cook hasn't seen them in a day. A page that doesn't ask sends no email.
drop function public.admin_send_failed_import(uuid, uuid, jsonb);
create function public.admin_send_failed_import(
  p_id uuid,
  p_recipe_id uuid,
  p_content jsonb,
  p_email_if_unseen boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  v_case failed_imports;
  v_source recipes;
  v_recipe uuid;
  v_message uuid;
begin
  if v_admin is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  -- Held until the end, so a second click waits here and then finds the case closed.
  select * into v_case from failed_imports where id = p_id for update;
  if not found then
    raise exception 'case_not_found' using errcode = 'P0002';
  end if;
  if v_case.status <> 'open' then
    raise exception 'case_closed' using errcode = '55000';
  end if;

  select * into v_source from recipes where id = p_recipe_id and user_id = v_admin;
  if not found then
    raise exception 'recipe_not_found' using errcode = 'P0002';
  end if;
  if v_source.extraction_status <> 'full' then
    raise exception 'recipe_incomplete' using errcode = '22023';
  end if;
  -- Remixed or changed for the admin's kitchen, so it isn't the recipe the cook asked for. An edit by hand is fine:
  -- that is how an admin corrects what was read from a screenshot.
  if v_source.kitchen_original is not null or v_source.kitchen_adapted_summary is not null then
    raise exception 'recipe_adapted' using errcode = '22023';
  end if;

  -- The admin's hearts, notes, photos and cooks stay with the admin. The link is the cook's, so importing it again
  -- finds this recipe.
  insert into recipes (
    user_id, title, image_url, image_generated, original_url, source_video_url, platform,
    ingredients, instructions, servings, pieces, estimated_time_minutes, calories, nutrition, cost_estimate,
    effort_level, extraction_status, extraction_source, calories_reasoning, time_reasoning, tags, missing_fields,
    appliances, diets, courses, treat_for, check_notes, ai_label, source_language
  )
  values (
    v_case.user_id, v_source.title,
    case when v_source.cook_photo_is_cover then null else v_source.image_url end,
    v_source.image_generated, v_case.url, v_source.source_video_url, v_case.platform,
    v_source.ingredients, v_source.instructions, v_source.servings, v_source.pieces, v_source.estimated_time_minutes,
    v_source.calories, v_source.nutrition, v_source.cost_estimate,
    v_source.effort_level, v_source.extraction_status,
    -- "manual" would tell the cook they wrote it.
    case when v_source.extraction_source = 'manual' then 'description' else v_source.extraction_source end,
    v_source.calories_reasoning, v_source.time_reasoning, v_source.tags, v_source.missing_fields,
    v_source.appliances, v_source.diets, v_source.courses, v_source.treat_for, v_source.check_notes,
    v_source.ai_label, v_source.source_language
  )
  returning id into v_recipe;

  insert into recipe_translations (recipe_id, language_code, title, ingredients, instructions, translation_version)
  select v_recipe, t.language_code, t.title, t.ingredients, t.instructions, t.translation_version
  from recipe_translations t
  where t.recipe_id = p_recipe_id
  on conflict (recipe_id, language_code) do nothing;

  insert into in_app_messages (
    name, status, presentation, tone, content, primary_action, frequency, ends_at, targeting, created_by
  )
  values (
    'Failed import: ' || left(v_source.title, 100), 'live', 'alert', 'success', p_content,
    jsonb_build_object('type', 'route', 'href', '/recipe/' || v_recipe),
    '{"type": "once"}'::jsonb, now() + interval '30 days',
    jsonb_build_object('userIds', jsonb_build_array(v_case.user_id::text)), v_admin
  )
  returning id into v_message;

  update failed_imports
  set status = 'sent', closed_at = now(), closed_by = v_admin, recipe_id = v_recipe, message_id = v_message,
      email_if_unseen = coalesce(p_email_if_unseen, false)
  where id = p_id;

  return v_recipe;
end;
$$;

revoke all on function public.admin_send_failed_import(uuid, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.admin_send_failed_import(uuid, uuid, jsonb, boolean) to authenticated;

-- ── Every hour ─────────────────────────────────────────────────────────────
do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'pinch-recover-imports') then
    perform cron.unschedule('pinch-recover-imports');
  end if;
  perform cron.schedule(
    'pinch-recover-imports',
    '17 * * * *',
    $job$ select public.call_edge_function('recover-imports', 'x-email-cron-secret', 'email_cron_secret'); $job$
  );
end;
$schedule$;
