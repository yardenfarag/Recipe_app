-- PIN-219: where shared recipe links lose people.
--
-- 1. Four new product events. Never a token, a title or a name.
--      recipe_share_started  someone tapped Share. kind: link (a Pinch link), photo (a picture of what they cooked) or
--                            source (the original page, when there is no Pinch link).
--      recipe_shared         it left Pinch, as far as the app can tell. outcome: shared, copied, downloaded.
--      share_link_opened     a shared recipe was opened. at: page (the web page), app, web (the web app). Someone who
--                            goes on from the page to the app or the web app is counted once, on the page.
--      share_save_tapped     they tapped Save ("Make it yours"). at: as above.
-- 2. admin_share_steps: the counts for the admin dashboard, with the saves and new accounts from recipe_share_claims.

alter table public.product_events
  drop constraint if exists product_events_name_check;

alter table public.product_events
  add constraint product_events_name_check
  check (
    name in (
      'recipe_extracted',
      'recipe_saved',
      'paywall_viewed',
      'onboarding_completed',
      'web_intro_viewed',
      'web_intro_clicked',
      'app_shared',
      'heard_about',
      'recipe_cooked',
      'first_recipes_picked',
      'event_created',
      'event_menu_made',
      'event_list_made',
      'event_shared',
      'recipe_share_started',
      'recipe_shared',
      'share_link_opened',
      'share_save_tapped'
    )
  ) not valid;

alter table public.product_events validate constraint product_events_name_check;

-- Days start at midnight in p_tz, as in admin_dashboard. Admins' own shares, visits and saves are left out unless
-- p_include_admins, also on a browser or phone an admin has signed in on.
create or replace function public.admin_share_steps(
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
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_tz text := coalesce(nullif(trim(p_tz), ''), 'UTC');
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
  v_since := ((now() at time zone v_tz)::date - (v_days - 1))::timestamp at time zone v_tz;
  v_excluded := case
    when coalesce(p_include_admins, false) then '{}'::uuid[]
    else array(select id from profiles where is_admin = true)
  end;

  with
  ev as (
    select e.name, e.properties, coalesce(e.guest_install_id, e.user_id::text) as person
    from product_events e
    where e.created_at >= v_since
      and e.name in ('recipe_share_started', 'recipe_shared', 'share_link_opened', 'share_save_tapped')
      and not coalesce(e.user_id = any(v_excluded), false)
      and not exists (
        select 1 from product_events a
        where a.user_id = any(v_excluded) and a.guest_install_id = e.guest_install_id
      )
  ),
  claims as (
    select c.claimed_by, p.created_at >= c.created_at - interval '1 day' as is_new
    from recipe_share_claims c
    join profiles p on p.id = c.claimed_by
    where c.created_at >= v_since and not (c.claimed_by = any(v_excluded))
  )
  select jsonb_build_object(
    'started', (select count(*) from ev where name = 'recipe_share_started'),
    'started_photo', (select count(*) from ev where name = 'recipe_share_started' and properties->>'kind' = 'photo'),
    'shared', (select count(*) from ev where name = 'recipe_shared'),
    'shared_photo', (select count(*) from ev where name = 'recipe_shared' and properties->>'kind' = 'photo'),
    'opened', (select count(*) from ev where name = 'share_link_opened'),
    'opened_people', (select count(distinct person) from ev where name = 'share_link_opened'),
    'save_tapped_people', (select count(distinct person) from ev where name = 'share_save_tapped'),
    'saved', (select count(*) from claims),
    'saved_people', (select count(distinct claimed_by) from claims),
    -- The account was made in the day before the save: the link is most likely why.
    'new_people', (select count(distinct claimed_by) from claims where is_new)
  ) into v_result;

  return v_result;
end;
$$;

comment on function public.admin_share_steps(integer, text, boolean) is
  'PIN-219: how far shared recipe links get, for the admin dashboard.';

revoke all on function public.admin_share_steps(integer, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_share_steps(integer, text, boolean) to authenticated;
