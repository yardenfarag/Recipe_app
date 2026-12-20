-- The Ask Pinch page of the admin area: what people ask for, how asks end, and how often a kept recipe is given again.
--
-- Read from the tags on the ask's rows in ai_usage_events (askPinch.ts, `askTags`). Those hold no typed words and no
-- allergies, and purge_expired_personal_data empties them after 90 days, so no range is longer than that. No account
-- leaves this function, only counts.
--
-- Expand only: one new function.

-- Days start at midnight in p_tz, as in admin_dashboard. Admins' own asks are left out unless p_include_admins.
create or replace function public.admin_ask_stats(
  p_days integer default 30,
  p_tz text default 'UTC',
  p_include_admins boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 90));
  v_tz text := coalesce(nullif(trim(p_tz), ''), 'UTC');
  v_today date;
  v_since timestamptz;
  v_excluded uuid[];
  v_result jsonb;
begin
  if (select auth.uid()) is null or not public.is_current_user_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  begin
    perform now() at time zone v_tz;
  exception when invalid_parameter_value then
    v_tz := 'UTC';
  end;
  v_today := (now() at time zone v_tz)::date;
  v_since := (v_today - (v_days - 1))::timestamp at time zone v_tz;
  v_excluded := case
    when coalesce(p_include_admins, false) then '{}'::uuid[]
    else array(select id from profiles where is_admin = true)
  end;

  with
  -- One row per request. An ask that got questions is sent again with the answers, so that second row ("follow_up")
  -- is the same ask.
  asks as materialized (
    select
      e.user_id, e.status, e.metadata as m, e.total_cost_usd as cost,
      (e.created_at at time zone v_tz)::date as day,
      coalesce(e.metadata->>'clarified' = 'true', false) as follow_up,
      coalesce(e.metadata->>'reused' = 'true', false) as reused,
      case when jsonb_typeof(e.metadata->'ms_total') = 'number' then (e.metadata->>'ms_total')::numeric end as ms
    from ai_usage_events e
    where e.action = 'ask'
      and e.created_at >= v_since
      and not coalesce(e.user_id = any(v_excluded), false)
  ),
  made as (select * from asks where status = 'ok'),
  -- "dish" is null on purpose when the ask leaves something out, and missing on rows from before the tags.
  dishes as (
    select m->>'dish' as label, count(*) as count, count(*) filter (where reused) as reused
    from made where m->>'dish' is not null
    group by 1 order by 2 desc, 1 limit 100
  )
  select jsonb_build_object(
    'since', v_since,
    'asks', (select count(*) from asks where not follow_up),
    'people', (select count(distinct user_id) from asks),
    'recipes', (select count(*) from made),
    'cost_usd', (select coalesce(sum(cost), 0) from asks),
    'refused', (select count(*) from asks where status = 'read_refuse'),
    'imports', (select count(*) from asks where status = 'read_import'),
    'no_credits', (select count(*) from asks where status = 'insufficient_credits'),
    'daily_limit', (select count(*) from asks where status = 'daily_limit'),
    'failed', (
      select count(*) from asks
      where status not in ('ok', 'read_ask', 'read_refuse', 'read_import', 'insufficient_credits', 'daily_limit')
    ),
    'questions_asked', (select count(*) from asks where status = 'read_ask'),
    'questions_followed', (select count(*) from asks where follow_up),
    'recipes_skipped', (select count(*) from made where follow_up and m->>'skipped' = 'true'),
    'plain', (select count(*) from made where m->>'plain' = 'true'),
    'reused', (select count(*) from made where reused),
    'written_cost_usd', (select avg(cost) from made where not reused),
    'reused_cost_usd', (select avg(cost) from made where reused),
    'written_ms', (select percentile_cont(0.5) within group (order by ms) from made where not reused),
    'reused_ms', (select percentile_cont(0.5) within group (order by ms) from made where reused),
    -- Kept now, whatever the range: they are given for 90 days.
    'kept', (select count(*) from ask_recipes where created_at > now() - interval '90 days'),
    'dishes', (select coalesce(jsonb_agg(to_jsonb(d) order by d.count desc, d.label), '[]') from dishes d),
    'dishes_hidden', (select count(*) from made where m ? 'dish' and m->>'dish' is null),
    'cuisines', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.count desc, x.label), '[]') from (
        select m->>'cuisine' as label, count(*) as count
        from made where m->>'cuisine' is not null group by 1 order by 2 desc, 1 limit 50
      ) x
    ),
    'languages', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.count desc, x.label), '[]') from (
        select m->>'app_language' as label, count(*) as count
        from asks where not follow_up and m->>'app_language' is not null group by 1
      ) x
    ),
    'servings', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.count desc, x.label), '[]') from (
        select m->>'servings' as label, count(*) as count from made where m ? 'servings' group by 1
      ) x
    ),
    'eaters', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.count desc, x.label), '[]') from (
        select
          case when m->>'eater' = 'people' and m->>'kind' = 'drink' then 'drink' else m->>'eater' end as label,
          count(*) as count
        from made where m->>'eater' is not null group by 1
      ) x
    ),
    'refusals', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.count desc, x.label), '[]') from (
        select coalesce(m->>'reason', 'unknown') as label, count(*) as count
        from asks where status = 'read_refuse' group by 1
      ) x
    ),
    'days', (
      select jsonb_agg(jsonb_build_object(
        'date', d.day::date,
        'recipes', (select count(*) from made a where a.day = d.day::date)
      ) order by d.day)
      from generate_series(v_today - (v_days - 1), v_today, interval '1 day') as d(day)
    )
  ) into v_result;

  return v_result;
end;
$$;

comment on function public.admin_ask_stats(integer, text, boolean) is
  'Counts for the Ask Pinch page of the admin area. Tags only: no typed words, no accounts.';

revoke all on function public.admin_ask_stats(integer, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_ask_stats(integer, text, boolean) to authenticated;
