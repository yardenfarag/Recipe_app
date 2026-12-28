-- Failed imports (PIN-251, part 1): when a link can't be read, the cook leaves without the recipe. extract-recipe keeps
-- the link here, one case per cook and link, and an admin can add the recipe to that cook's Library and tell them.
--
--   * Closed to the API roles. extract-recipe writes with the service role; admins go through the admin_* functions,
--     which check profiles.is_admin.
--   * Nothing reaches a cook except through admin_send_failed_import: one call, with the recipe and the exact words,
--     and only once per case. The rule lives here and not in the page, so the agent of part 2 can't go around it.
--   * A case goes 30 days after the last try, and with the account.

create table public.failed_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- The post's id ("instagram:DhMwn") or the tidied link: what makes two tries the same case (failedImports.ts).
  link_key text not null check (char_length(link_key) between 1 and 2100),
  url text not null check (char_length(url) between 1 and 2048),
  platform text not null check (char_length(platform) between 1 and 40),
  -- What the cook was told (fetchErrorMessage.ts), or try_again when the import broke on our side.
  failure_code text not null check (char_length(failure_code) between 1 and 60),
  error_message text check (char_length(error_message) <= 500),
  -- The app's language at the last try; null from old app builds.
  language text check (language ~ '^[a-z]{2}$'),
  tries integer not null default 1 check (tries >= 1),
  first_failed_at timestamptz not null default now(),
  last_failed_at timestamptz not null default now(),
  -- open; worked: a later try gave the cook the recipe; sent: an admin added it; dismissed: an admin set it aside.
  status text not null default 'open' check (status in ('open', 'worked', 'sent', 'dismissed')),
  closed_at timestamptz,
  closed_by uuid references public.profiles(id) on delete set null,
  recipe_id uuid references public.recipes(id) on delete set null,
  message_id uuid references public.in_app_messages(id) on delete set null,
  unique (user_id, link_key)
);

comment on table public.failed_imports is
  'PIN-251: links a cook could not import, one row per cook and link, for the admin page. Deleted 30 days after the last try.';

create index failed_imports_last_failed_idx on public.failed_imports (last_failed_at desc);
create index failed_imports_recipe_idx on public.failed_imports (recipe_id) where recipe_id is not null;
create index failed_imports_message_idx on public.failed_imports (message_id) where message_id is not null;

alter table public.failed_imports enable row level security;
revoke all on public.failed_imports from public, anon, authenticated;
grant select, insert, update, delete on public.failed_imports to service_role;

-- ── Written by extract-recipe ──────────────────────────────────────────────
-- Another try of the same link adds to its case. A case the cook had solved opens again; one an admin has closed
-- stays closed. A cook has at most 50 cases, so a script can't fill the table.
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
        closed_at = case when f.status = 'worked' then null else f.closed_at end;
end;
$$;

revoke all on function public.record_failed_import(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_failed_import(uuid, text, text, text, text, text, text) to service_role;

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
        f.message_id, m.first_seen_at as seen_at, m.clicked_at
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

-- Copies one of the admin's own recipes into the cook's Library and shows them the message, together or not at all.
-- p_content is the words, per language, as in_app_messages keeps them. Free for the cook, and never on the Hub: only
-- extract-recipe publishes there. Returns the new recipe's id.
create or replace function public.admin_send_failed_import(p_id uuid, p_recipe_id uuid, p_content jsonb)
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
  set status = 'sent', closed_at = now(), closed_by = v_admin, recipe_id = v_recipe, message_id = v_message
  where id = p_id;

  return v_recipe;
end;
$$;

-- Sets a case aside, or brings it back. One that was sent can't be opened again.
create or replace function public.admin_dismiss_failed_import(p_id uuid, p_dismissed boolean default true)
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
  set status = case when p_dismissed then 'dismissed' else 'open' end,
      closed_at = case when p_dismissed then now() end,
      closed_by = case when p_dismissed then auth.uid() end
  where id = p_id and status = case when p_dismissed then 'open' else 'dismissed' end;
  if not found then
    raise exception 'case_closed' using errcode = '55000';
  end if;
end;
$$;

revoke all on function public.admin_failed_imports(boolean, boolean) from public, anon, authenticated;
revoke all on function public.admin_send_failed_import(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.admin_dismiss_failed_import(uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_failed_imports(boolean, boolean) to authenticated;
grant execute on function public.admin_send_failed_import(uuid, uuid, jsonb) to authenticated;
grant execute on function public.admin_dismiss_failed_import(uuid, boolean) to authenticated;

-- ── Kept 30 days ───────────────────────────────────────────────────────────
do $schedule$
begin
  if exists (select 1 from cron.job where jobname = 'pinch-delete-old-failed-imports') then
    perform cron.unschedule('pinch-delete-old-failed-imports');
  end if;
  perform cron.schedule(
    'pinch-delete-old-failed-imports',
    '25 3 * * *',
    $job$ delete from public.failed_imports where last_failed_at < now() - interval '30 days'; $job$
  );
end;
$schedule$;
