import { ACTION_LOG_FILTERS, type ActionLogPage, type ActionLogQuery } from '../adminActionLog';
import { supabase } from './client';

/** One page of the admin log, newest first. `after` is the page before it. Admins only: the database checks. */
export async function fetchActionLog(
  query: ActionLogQuery,
  after?: Pick<ActionLogPage, 'next_before' | 'next_before_key'> | null,
): Promise<ActionLogPage> {
  const search = query.search.trim();
  const actions = ACTION_LOG_FILTERS.find((f) => f.key === query.filter)?.actions ?? null;
  const { data, error } = await supabase.rpc('admin_action_log', {
    p_background: query.background,
    p_include_admins: query.includeAdmins,
    p_limit: 100,
    ...(search ? { p_search: search } : {}),
    ...(actions ? { p_actions: actions } : {}),
    ...(after?.next_before && after.next_before_key
      ? { p_before: after.next_before, p_before_key: after.next_before_key }
      : {}),
  });
  if (error) throw error;
  return data as unknown as ActionLogPage;
}
