import type { AskStats } from '../adminAsk';
import { browserTimeZone } from './adminDashboard';
import { supabase } from './client';

/** What people ask Pinch for and how it goes, with days in the browser's timezone. Admins only. */
export async function fetchAdminAskStats(days: number, includeAdmins: boolean): Promise<AskStats> {
  const { data, error } = await supabase.rpc('admin_ask_stats', {
    p_days: days,
    p_tz: browserTimeZone(),
    p_include_admins: includeAdmins,
  });
  if (error) throw error;
  return data as unknown as AskStats;
}
