-- PIN-245: a fourth place for Pinchat's switch, 'web': on for every cook in the web app, and for admins only in the
-- phone apps (ADR 046, "The switch"). The phone side has not been looked at on a device yet, and the one switch
-- opened both at once.
--
--   * recipe_chat_settings.access also takes 'web'.
--   * recipe_chat_enabled() gets one optional argument, p_app. The web app sends 'web'. A phone build sends nothing,
--     the ones already on phones included, so a caller that doesn't say is a phone.
--   * admin_set_recipe_chat_access() takes the new value.
--
-- The switch stays where it is ('admins'), so this changes nothing for anyone until an admin turns it.

alter table public.recipe_chat_settings
  drop constraint if exists recipe_chat_settings_access_check;

alter table public.recipe_chat_settings
  add constraint recipe_chat_settings_access_check
  check (access in ('off', 'admins', 'web', 'everyone'));

comment on table public.recipe_chat_settings is
  'PIN-245: one row. Who Pinchat is on for: off, admins, web (everyone in the web app, admins in the phone apps) or '
  'everyone. Changed with admin_set_recipe_chat_access.';

-- Whether Pinchat is on for the caller, in the app they call from. A guest gets true only where it is on for
-- everyone (the button then asks them to sign in). The setting itself never leaves: a cook can't tell 'off' from
-- 'admins'.
--
-- An argument can't be added to a function in place, and two functions with this name could not be told apart by a
-- call without arguments. So the old one goes and this one comes in the same transaction; a call without arguments
-- (every phone build) lands here with p_app null.
drop function if exists public.recipe_chat_enabled();

create or replace function public.recipe_chat_enabled(p_app text default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select s.access = 'everyone'
      or (s.access = 'web' and coalesce(p_app, '') = 'web')
      or (s.access in ('admins', 'web') and public.is_current_user_admin())
    from public.recipe_chat_settings s
    where s.id
  ), false);
$$;

revoke all on function public.recipe_chat_enabled(text) from public;
grant execute on function public.recipe_chat_enabled(text) to anon, authenticated, service_role;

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
  if p_access is null or p_access not in ('off', 'admins', 'web', 'everyone') then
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
