-- One person's flow through the app, for the admin People page.
--
-- * interaction_events gets a fourth kind, 'setting': a choice the person saved (theme, language, avatar, diet,
--   vibration…), named by the setting with the new value in properties.value. Taps only say a control was
--   pressed; a setting row says what it was set to. Expand only: older apps never send it.
-- * admin_user_flow(p_user_id) returns that person's most recent sessions with every event in them, including the
--   guest events of a session they signed into partway (what they did before signing up). Admins only.

alter table public.interaction_events drop constraint if exists interaction_events_kind_check;
alter table public.interaction_events
  add constraint interaction_events_kind_check check (kind in ('screen', 'tap', 'auth', 'setting'));

comment on column public.interaction_events.kind is
  'screen: a route was shown. tap: a control was pressed. auth: login, signup, logout or a failure. setting: a saved choice, its new value in properties.value.';

create or replace function public.admin_user_flow(
  p_user_id uuid,
  p_before timestamptz default null,
  p_sessions int default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit int := least(greatest(coalesce(p_sessions, 20), 1), 100);
  v_sessions jsonb;
  v_more boolean;
begin
  if (select auth.uid()) is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  with mine as (
    select e.session_id, max(e.occurred_at) as last_at
    from public.interaction_events e
    where e.user_id = p_user_id
    group by e.session_id
  ),
  picked as (
    select m.session_id, m.last_at
    from mine m
    where p_before is null or m.last_at < p_before
    order by m.last_at desc
    limit v_limit + 1
  ),
  shown as (
    select * from picked order by last_at desc limit v_limit
  )
  select
    coalesce(jsonb_agg(s.session order by s.last_at desc), '[]'::jsonb),
    (select count(*) from picked) > v_limit
  into v_sessions, v_more
  from (
    select
      sh.last_at,
      jsonb_build_object(
        'session_id', sh.session_id,
        'platform', ev.platform,
        'app_version', ev.app_version,
        'started_at', ev.started_at,
        'last_at', ev.last_at,
        'event_count', ev.event_count,
        'events', ev.events
      ) as session
    from shown sh
    cross join lateral (
      select
        min(x.platform) as platform,
        max(x.app_version) as app_version,
        min(x.occurred_at) as started_at,
        max(x.occurred_at) as last_at,
        count(*)::int as event_count,
        jsonb_agg(jsonb_build_object(
          'kind', x.kind,
          'name', x.name,
          'screen', x.screen,
          'properties', x.properties,
          'at', x.occurred_at,
          'signed_in', x.user_id is not null
        ) order by x.occurred_at, x.id) as events
      from (
        -- At most 600 events of one session: the logging cap per 10 minutes, so a long session shows its start.
        select e.*
        from public.interaction_events e
        where e.session_id = sh.session_id
          and (e.user_id = p_user_id or e.user_id is null)
        order by e.occurred_at, e.id
        limit 600
      ) x
    ) ev
  ) s;

  return jsonb_build_object('sessions', v_sessions, 'has_more', v_more);
end;
$$;

revoke all on function public.admin_user_flow(uuid, timestamptz, int) from public;
revoke all on function public.admin_user_flow(uuid, timestamptz, int) from anon;
revoke all on function public.admin_user_flow(uuid, timestamptz, int) from authenticated;
grant execute on function public.admin_user_flow(uuid, timestamptz, int) to authenticated;
