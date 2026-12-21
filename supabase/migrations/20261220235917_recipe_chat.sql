-- PIN-245: Pinchat, the cooking assistant on a recipe (ADR 046). The recipe-chat function answers a signed-in cook's
-- questions about the recipe they have open.
--
--   * recipe_chat_settings: the one switch (off / admins / everyone). It starts as 'admins', so this deploys dark.
--   * recipe_chat_suggestions: the suggested questions written for a recipe, kept by the recipe's text and language.
--   * recipe_chat_votes: thumbs up and down. No cook and no text on a row.
--   * recipe_chat_reports: "Report this answer": the one question and answer a cook chose to send. Deleted after 90 days.
--   * Daily caps: 'chat_question', 'chat_photo', 'chat_rejected_photo', 'chat_attempt', 'chat_suggest', 'chat_vote',
--     'chat_report', 'chat_fixed'.
--
-- Questions, answers and photos are stored nowhere else: not in these tables, not in ai_usage_events.
-- Expand only: new tables and functions, and two functions redefined with one more entry each.

-- ── The switch ─────────────────────────────────────────────────────────────
create table if not exists public.recipe_chat_settings (
  id boolean primary key default true check (id),
  access text not null default 'admins' check (access in ('off', 'admins', 'everyone')),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

comment on table public.recipe_chat_settings is
  'PIN-245: one row. Who Pinchat is on for: off, admins or everyone. Changed with admin_set_recipe_chat_access.';

insert into public.recipe_chat_settings (id) values (true) on conflict (id) do nothing;

-- No policies: read through recipe_chat_enabled(), written through admin_set_recipe_chat_access().
alter table public.recipe_chat_settings enable row level security;
revoke all on public.recipe_chat_settings from anon, authenticated;

-- Whether Pinchat is on for the caller. A guest gets true only when it is on for everyone (the button then asks them
-- to sign in). The setting itself never leaves: a cook can't tell 'off' from 'admins'.
create or replace function public.recipe_chat_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select s.access = 'everyone' or (s.access = 'admins' and public.is_current_user_admin())
    from public.recipe_chat_settings s
    where s.id
  ), false);
$$;

revoke all on function public.recipe_chat_enabled() from public;
grant execute on function public.recipe_chat_enabled() to anon, authenticated, service_role;

create or replace function public.admin_set_recipe_chat_access(p_access text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  if p_access is null or p_access not in ('off', 'admins', 'everyone') then
    raise exception 'invalid_access' using errcode = '22023';
  end if;
  insert into public.recipe_chat_settings (id, access, updated_at, updated_by)
  values (true, p_access, now(), (select auth.uid()))
  on conflict (id) do update
    set access = excluded.access, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  return p_access;
end;
$$;

revoke all on function public.admin_set_recipe_chat_access(text) from public, anon, authenticated;
grant execute on function public.admin_set_recipe_chat_access(text) to authenticated;

-- ── Suggested questions ────────────────────────────────────────────────────
create table if not exists public.recipe_chat_suggestions (
  content_key text not null check (content_key ~ '^[0-9a-f]{64}$'),
  language_code text not null check (language_code in ('en', 'he', 'ar', 'ru', 'es')),
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 6),
  version integer not null default 1 check (version between 1 and 1000),
  created_at timestamptz not null default now(),
  primary key (content_key, language_code)
);

comment on table public.recipe_chat_suggestions is
  'PIN-245: suggested Pinchat questions for a recipe. content_key is a hash of the recipe''s title, ingredients and '
  'steps (recipeChat/recipe.ts), so only someone who could load the recipe can find its row. Server only.';

alter table public.recipe_chat_suggestions enable row level security;
revoke all on public.recipe_chat_suggestions from anon, authenticated;

-- ── Thumbs ─────────────────────────────────────────────────────────────────
create table if not exists public.recipe_chat_votes (
  answer_id uuid primary key,
  vote text not null check (vote in ('up', 'down')),
  model text not null check (char_length(model) <= 120),
  had_photo boolean not null default false,
  outcome text not null check (char_length(outcome) <= 40),
  language_code text not null check (char_length(language_code) <= 10),
  recipe_kind text not null check (recipe_kind in ('library', 'hub', 'share')),
  -- The day only: an exact time could be matched with what a cook did at that moment.
  created_at timestamptz not null default date_trunc('day', now(), 'UTC'),
  updated_at timestamptz not null default date_trunc('day', now(), 'UTC')
);

comment on table public.recipe_chat_votes is
  'PIN-245: a thumb on one Pinchat answer. answer_id is made for the answer''s ticket and is stored nowhere else (a '
  'report keeps a different id made from it); a row has no cook, no question, no answer and only the day. Server only.';

create index if not exists recipe_chat_votes_created_idx on public.recipe_chat_votes (created_at desc);

alter table public.recipe_chat_votes enable row level security;
revoke all on public.recipe_chat_votes from anon, authenticated;

-- ── Reports ────────────────────────────────────────────────────────────────
create table if not exists public.recipe_chat_reports (
  id uuid primary key default gen_random_uuid(),
  answer_id uuid not null unique,
  user_id uuid not null references public.profiles (id) on delete cascade,
  recipe_kind text not null check (recipe_kind in ('library', 'hub', 'share')),
  recipe_ref text check (char_length(recipe_ref) <= 120),
  recipe_title text check (char_length(recipe_title) <= 200),
  question text not null default '' check (char_length(question) <= 600),
  answer text not null check (char_length(answer) <= 4500),
  note text check (char_length(note) <= 400),
  photo bytea check (photo is null or octet_length(photo) <= 1200000),
  model text not null check (char_length(model) <= 120),
  had_photo boolean not null default false,
  outcome text not null check (char_length(outcome) <= 40),
  language_code text not null check (char_length(language_code) <= 10),
  answered_at timestamptz,
  text_verified boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.recipe_chat_reports is
  'PIN-245: "Report this answer". The one question and answer a cook chose to send, and their photo only when they '
  'ticked the box. Deleted after 90 days (purge_expired_personal_data) and with the account. Server and admins only.';
comment on column public.recipe_chat_reports.text_verified is
  'The question and answer match the fingerprints in the answer''s ticket: this is what the server sent.';
comment on column public.recipe_chat_reports.recipe_ref is
  'A Library recipe''s or Hub card''s id. Null for a shared link: its token is a key to the recipe.';

create index if not exists recipe_chat_reports_created_idx on public.recipe_chat_reports (created_at desc);
create index if not exists recipe_chat_reports_user_idx on public.recipe_chat_reports (user_id);

alter table public.recipe_chat_reports enable row level security;
revoke all on public.recipe_chat_reports from anon, authenticated;

-- ── The admin page ─────────────────────────────────────────────────────────
-- The switch, how questions ended, the thumbs, and how many reports wait. Counts only.
create or replace function public.admin_recipe_chat_overview(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 90));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_result jsonb;
begin
  if (select auth.uid()) is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  with asked as (
    select e.status, e.user_id, e.total_cost_usd as cost, e.metadata as m
    from ai_usage_events e
    where e.action = 'recipe_chat' and e.created_at >= v_since
  ),
  answered as (select * from asked where status = 'ok'),
  voted as (select * from recipe_chat_votes v where v.created_at >= v_since)
  select jsonb_build_object(
    'days', v_days,
    'access', (select s.access from recipe_chat_settings s where s.id),
    'access_changed_at', (select s.updated_at from recipe_chat_settings s where s.id),
    'questions', (select count(*) from asked),
    'cooks', (select count(distinct user_id) from asked),
    'with_photo', (select count(*) from asked where m->>'photo' = 'true'),
    'cost_usd', coalesce((select sum(cost) from asked), 0),
    'cost_per_answer_usd', (select avg(cost) from answered),
    'first_words_ms', (
      select percentile_cont(0.5) within group (order by (m->>'first_text_ms')::numeric)
      from answered where jsonb_typeof(m->'first_text_ms') = 'number'
    ),
    'first_words_ms_slow', (
      select percentile_cont(0.9) within group (order by (m->>'first_text_ms')::numeric)
      from answered where jsonb_typeof(m->'first_text_ms') = 'number'
    ),
    'by_status', coalesce((
      select jsonb_agg(jsonb_build_object('status', status, 'count', n) order by n desc, status)
      from (select status, count(*) as n from asked group by status) s
    ), '[]'::jsonb),
    'votes_up', (select count(*) from voted where vote = 'up'),
    'votes_down', (select count(*) from voted where vote = 'down'),
    'votes_by_model', coalesce((
      select jsonb_agg(jsonb_build_object('model', model, 'up', up, 'down', down) order by up + down desc, model)
      from (
        select model, count(*) filter (where vote = 'up') as up, count(*) filter (where vote = 'down') as down
        from voted group by model
      ) v
    ), '[]'::jsonb),
    'reports', (select count(*) from recipe_chat_reports)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_recipe_chat_overview(integer) from public, anon, authenticated;
grant execute on function public.admin_recipe_chat_overview(integer) to authenticated;

-- Reports, newest first. The photo is not in the list: admin_recipe_chat_report_photo reads one.
create or replace function public.admin_recipe_chat_reports(p_limit integer default 50, p_before timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_result jsonb;
begin
  if (select auth.uid()) is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row order by created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      r.created_at,
      jsonb_build_object(
        'id', r.id,
        'created_at', r.created_at,
        'email', p.email,
        'recipe_kind', r.recipe_kind,
        'recipe_ref', r.recipe_ref,
        'recipe_title', r.recipe_title,
        'question', r.question,
        'answer', r.answer,
        'note', r.note,
        'has_photo', r.photo is not null,
        'model', r.model,
        'outcome', r.outcome,
        'language', r.language_code,
        'text_verified', r.text_verified
      ) as row
    from recipe_chat_reports r
    left join profiles p on p.id = r.user_id
    where p_before is null or r.created_at < p_before
    order by r.created_at desc
    limit v_limit
  ) page;

  return v_result;
end;
$$;

revoke all on function public.admin_recipe_chat_reports(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_recipe_chat_reports(integer, timestamptz) to authenticated;

-- One report's photo, as base64 of a JPEG. Null when the cook didn't include it.
create or replace function public.admin_recipe_chat_report_photo(p_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  return (select replace(encode(r.photo, 'base64'), E'\n', '') from recipe_chat_reports r where r.id = p_id);
end;
$$;

revoke all on function public.admin_recipe_chat_report_photo(uuid) from public, anon, authenticated;
grant execute on function public.admin_recipe_chat_report_photo(uuid) to authenticated;

-- A report that was read and dealt with.
create or replace function public.admin_delete_recipe_chat_report(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select auth.uid()) is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  delete from public.recipe_chat_reports where id = p_id;
  return found;
end;
$$;

revoke all on function public.admin_delete_recipe_chat_report(uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_recipe_chat_report(uuid) to authenticated;

-- ── Daily caps ─────────────────────────────────────────────────────────────
-- Same as 20261220130000_ask_pinch.sql plus the eight 'chat_*' actions.
alter table public.ai_usage_daily
  drop constraint if exists ai_usage_daily_action_check;

alter table public.ai_usage_daily
  add constraint ai_usage_daily_action_check
  check (action in (
    'substitution', 'translation', 'fridge_match', 'content_gate', 'remix', 'extract_attempt',
    'recipe_edit', 'pantry_scan', 'recipe_diets', 'ask_read',
    'chat_question', 'chat_photo', 'chat_rejected_photo', 'chat_attempt', 'chat_suggest', 'chat_vote', 'chat_report',
    'chat_fixed'
  ));

create or replace function public.reserve_daily_ai_usage(
  p_user_id uuid,
  p_action text,
  p_usage_date date,
  p_limit int
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  new_count int;
begin
  if p_action not in (
    'substitution',
    'translation',
    'fridge_match',
    'content_gate',
    'remix',
    'extract_attempt',
    'recipe_edit',
    'pantry_scan',
    'recipe_diets',
    'ask_read',
    'chat_question',
    'chat_photo',
    'chat_rejected_photo',
    'chat_attempt',
    'chat_suggest',
    'chat_vote',
    'chat_report',
    'chat_fixed'
  ) then
    raise exception 'invalid_action';
  end if;
  if p_usage_date is null then raise exception 'invalid_usage_date'; end if;
  if p_limit is null or p_limit < 1 then raise exception 'invalid_limit'; end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'profile_not_found';
  end if;

  insert into public.ai_usage_daily (user_id, action, usage_date, usage_count, updated_at)
  values (p_user_id, p_action, p_usage_date, 1, now())
  on conflict (user_id, action, usage_date) do update
    set usage_count = public.ai_usage_daily.usage_count + 1,
        updated_at = now()
    where public.ai_usage_daily.usage_count < p_limit
  returning usage_count into new_count;

  return coalesce(new_count, -1);
end;
$$;

-- ── Retention ──────────────────────────────────────────────────────────────
-- Same as 20261122101000_abuse_limits.sql, plus: reported answers after 90 days, and suggested questions nobody has
-- been shown for half a year (they are written again the next time the recipe is opened).
create or replace function public.purge_expired_personal_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.product_events where created_at < now() - interval '13 months';

  update public.ai_usage_events
  set guest_install_id = null, metadata = '{}'::jsonb, error_message = null
  where created_at < now() - interval '90 days'
    and (guest_install_id is not null or metadata <> '{}'::jsonb or error_message is not null);

  delete from public.purchase_webhook_failures where created_at < now() - interval '90 days';

  -- Visitors who never signed in. A visitor's rows from a session that later signed in belong
  -- to that account's history and stay with it.
  delete from public.interaction_events e
  where e.user_id is null
    and e.created_at < now() - interval '90 days'
    and not exists (
      select 1 from public.interaction_events u
      where u.session_id = e.session_id and u.user_id is not null
    );

  delete from public.request_rate_events where created_at < now() - interval '1 day';

  delete from public.recipe_chat_reports where created_at < now() - interval '90 days';
  delete from public.recipe_chat_suggestions where created_at < now() - interval '180 days';
end;
$$;

revoke all on function public.purge_expired_personal_data() from public, anon, authenticated;
grant execute on function public.purge_expired_personal_data() to service_role;

-- ── The admin Logs ─────────────────────────────────────────────────────────
-- A Pinchat question is something a person did, so it is in the list ('recipe_chat'), with how it ended and what it
-- cost. Never what was asked. Otherwise the function is the one from 20261220150000_asks_in_logs.sql.
create or replace function public.admin_action_log(
  p_before timestamptz default null,
  p_before_key text default null,
  p_search text default null,
  p_actions text[] default null,
  p_background boolean default false,
  p_include_admins boolean default false,
  p_limit int default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 100), 1), 200);
  v_needle text := nullif(lower(trim(coalesce(p_search, ''))), '');
  v_result jsonb;
begin
  if (select auth.uid()) is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  with
  -- One light row per action. The details of an AI row (or a refused import) are read further down by record_id, for
  -- the page's rows only.
  log(key, at, action, status, background, user_id, guest_install_id, record_id, title, detail) as (
    select
      'ai:' || e.id, e.created_at, e.action, e.status,
      -- A food check that stopped the import is the only trace of what the person tried.
      not (
        e.action in (
          'extract', 'remix', 'translate', 'substitution', 'fridge_match', 'invent', 'repair', 'pantry_scan',
          'recipe_edit_check', 'ask', 'recipe_chat'
        )
        or (e.action = 'content_gate' and e.status in ('rejected', 'daily_limit'))
      ),
      e.user_id, e.guest_install_id, e.id, null::text, null::text
    from ai_usage_events e
    union all
    -- No credits: the app said so without starting the import, so there is no AI row.
    select
      'refused:' || b.id, b.created_at, case when b.properties->>'mode' = 'invent' then 'invent' else 'extract' end,
      'insufficient_credits', false, b.user_id, b.guest_install_id, b.id, null, 'not started'
    from product_events b
    where b.name = 'import_out_of_credits'
    union all
    select
      'signup:' || p.id, p.created_at, 'signup', 'ok', false, p.id, null, null::uuid, null, null
    from profiles p
    union all
    select
      'purchase:' || g.id, g.created_at, 'purchase', case when g.revoked_at is null then 'ok' else 'refunded' end,
      false, g.user_id, null, null, null, g.credits || ' credits · ' || g.provider
    from purchase_credit_grants g
    union all
    select
      'share:' || md5(s.token), s.created_at, 'share_recipe', case when s.revoked_at is null then 'ok' else 'stopped' end,
      false, s.created_by, null, null, s.snapshot->>'title',
      case when s.claim_count > 0 then 'saved ' || s.claim_count || '×' end
    from recipe_shares s
    union all
    select
      'claim:' || md5(c.token || c.claimed_by), c.created_at, 'save_shared_recipe', 'ok',
      false, c.claimed_by, null, null, r.title, null
    from recipe_share_claims c
    left join recipes r on r.id = c.recipe_id
    union all
    select
      'event:' || md5(s.token), s.created_at, 'share_event', 'ok', false, ev.user_id, null, null, ev.name, null
    from event_shares s
    join events ev on ev.id = s.event_id
    union all
    select
      'photo:' || k.id, k.created_at, 'cook_photo', 'ok', false, k.user_id, null, null, r.title, null
    from recipe_cooks k
    left join recipes r on r.id = k.recipe_id
    where k.photo_url is not null
    union all
    select
      'household:' || h.id, h.created_at, 'household_' || h.kind, 'ok', false, h.actor_id, null, null, null,
      case when h.kind = 'list_added' then h.item_count || ' items' end
    from household_activity h
    union all
    select
      'support:' || t.id, t.created_at, 'contact_support', t.status, false, t.user_id, null, null, null, t.category
    from support_tickets t
    union all
    select
      'email:' || m.id, m.sent_at, 'email_sent', 'ok', true, m.user_id, null, null, null, m.kind
    from email_sends m
    union all
    select
      'nudge:' || n.user_id || n.kind || n.channel, n.sent_at, 'nudge_sent', 'ok', true, n.user_id, null, null, null,
      n.kind || ' · ' || n.channel
    from nudge_sends n
  ),
  picked as (
    select l.*, p.email, coalesce(p.is_admin, false) as is_admin
    from log l
    left join profiles p on p.id = l.user_id
    where (coalesce(p_background, false) or not l.background)
      and (p_actions is null or l.action = any(p_actions))
      and (coalesce(p_include_admins, false) or not coalesce(p.is_admin, false))
      and (
        v_needle is null
        or strpos(lower(p.email), v_needle) > 0
        or l.user_id::text = v_needle
        or lower(l.guest_install_id) = v_needle
      )
      and (
        p_before is null
        or l.at < p_before
        or (l.at = p_before and l.key collate "C" < p_before_key)
      )
    order by l.at desc, l.key collate "C" desc
    limit v_limit + 1
  ),
  page as (
    select * from picked order by at desc, key collate "C" desc limit v_limit
  ),
  oldest as (
    select at, key from page order by at, key collate "C" limit 1
  )
  select jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'key', l.key,
          'at', l.at,
          'action', l.action,
          'status', l.status,
          'background', l.background,
          'user_id', l.user_id,
          'email', l.email,
          'is_admin', l.is_admin,
          'guest_install_id', l.guest_install_id,
          'title', coalesce(l.title, r.title),
          'detail', l.detail,
          'platform', coalesce(e.platform, b.properties->>'recipe_platform'),
          'source', e.extraction_source,
          'language', e.metadata->>'targetLanguage',
          'variant', e.metadata->>'variant',
          'message', left(e.error_message, 300),
          'credits', e.tokens_charged,
          'cost_usd', e.total_cost_usd,
          'duration_ms', e.duration_ms
        )
        order by l.at desc, l.key collate "C" desc
      )
      from page l
      left join ai_usage_events e on e.id = l.record_id
      left join product_events b on b.id = l.record_id and b.name = 'import_out_of_credits'
      -- The text compare keeps a malformed id from failing the whole page.
      left join recipes r on r.user_id = l.user_id and r.id::text = e.metadata->>'recipe_id'
    ), '[]'::jsonb),
    'has_more', (select count(*) from picked) > v_limit,
    'next_before', (select at from oldest),
    'next_before_key', (select key from oldest)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_action_log(timestamptz, text, text, text[], boolean, boolean, int)
  from public, anon, authenticated;
grant execute on function public.admin_action_log(timestamptz, text, text, text[], boolean, boolean, int)
  to authenticated;
