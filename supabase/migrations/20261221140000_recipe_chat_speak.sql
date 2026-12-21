-- Pinchat's own voice (PIN-245, ADR 046): an answer read aloud by a voice model is a daily-capped action.
--
--   * Daily cap: 'chat_speak', one for every answer the server turns into sound.
--
-- Nothing else changes. No table, no column: the sound is made, sent and forgotten.

-- ── Daily caps ─────────────────────────────────────────────────────────────
-- Same as 20261220235917_recipe_chat.sql plus 'chat_speak'.
alter table public.ai_usage_daily
  drop constraint if exists ai_usage_daily_action_check;

alter table public.ai_usage_daily
  add constraint ai_usage_daily_action_check
  check (action in (
    'substitution', 'translation', 'fridge_match', 'content_gate', 'remix', 'extract_attempt',
    'recipe_edit', 'pantry_scan', 'recipe_diets', 'ask_read',
    'chat_question', 'chat_photo', 'chat_rejected_photo', 'chat_attempt', 'chat_suggest', 'chat_vote', 'chat_report',
    'chat_fixed', 'chat_speak'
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
    'chat_fixed',
    'chat_speak'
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
