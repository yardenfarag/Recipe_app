-- Refused imports in the admin Logs.
--
-- 1. A new product event, import_out_of_credits: the app refused an import because there are no credits, without asking
--    the server. mode: extract or invent. recipe_platform: the link's platform, or photo.
-- 2. admin_action_log shows it as the extraction or guess it would have been. Otherwise the function is the one from
--    20261215160000.
-- 3. Rejected food checks and Hub checks now say why in error_message, which is what the admin pages show. This fills
--    in the ones from before, from their metadata.

-- 1.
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
      'share_save_tapped',
      'import_out_of_credits'
    )
  ) not valid;

alter table public.product_events validate constraint product_events_name_check;

-- 2.
-- Newest first, p_limit rows at a time; next_before and next_before_key are the arguments for the next page.
--
-- p_search: part of an email, or a whole user id or install id.
-- p_actions: only these actions (null for all).
-- p_background: also what the server did on its own after an action (food checks that passed, Hub publishing, diet
--   labels, emails). Off, the list is only what a person asked for.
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
          'recipe_edit_check'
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

-- 3.
update public.ai_usage_events
set error_message = case
  when action = 'hub_moderation' then replace(metadata->>'reason', '_', ' ')
  else 'not food'
end
where status = 'rejected' and error_message is null and action in ('content_gate', 'hub_moderation');
