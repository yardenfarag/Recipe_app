import type { CollectionShareSteps, Dashboard, ShareSteps, UserDetail } from '../adminDashboard';
import type { DashboardInsights } from '../adminHints';
import type { UserFlowPage } from '../userFlow';
import { supabase } from './client';

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Everything the dashboard overview shows, bucketed by day in the browser's timezone. */
export async function fetchAdminDashboard(days: number, includeAdmins: boolean): Promise<Dashboard> {
  const { data, error } = await supabase.rpc('admin_dashboard', {
    p_days: days,
    p_tz: browserTimeZone(),
    p_include_admins: includeAdmins,
  });
  if (error) throw error;
  return data as Dashboard;
}

/** Per-platform extraction, Jev gate outcomes, translations and latency, for the dashboard's hints (PIN-49). */
export async function fetchAdminDashboardInsights(days: number, includeAdmins: boolean): Promise<DashboardInsights> {
  const { data, error } = await supabase.rpc('admin_dashboard_insights', {
    p_days: days,
    p_tz: browserTimeZone(),
    p_include_admins: includeAdmins,
  });
  if (error) throw error;
  return data as DashboardInsights;
}

/** Shares, link visits and saves, to see where shared recipes lose people (PIN-219). */
export async function fetchAdminShareSteps(days: number, includeAdmins: boolean): Promise<ShareSteps> {
  const { data, error } = await supabase.rpc('admin_share_steps', {
    p_days: days,
    p_tz: browserTimeZone(),
    p_include_admins: includeAdmins,
  });
  if (error) throw error;
  return data as unknown as ShareSteps;
}

/** The same for shared collections (PIN-220). */
export async function fetchAdminCollectionShareSteps(days: number, includeAdmins: boolean): Promise<CollectionShareSteps> {
  const { data, error } = await supabase.rpc('admin_collection_share_steps', {
    p_days: days,
    p_tz: browserTimeZone(),
    p_include_admins: includeAdmins,
  });
  if (error) throw error;
  return data as unknown as CollectionShareSteps;
}

export async function fetchAdminUserDetail(userId: string): Promise<UserDetail> {
  const { data, error } = await supabase.rpc('admin_user_detail', { p_user_id: userId });
  if (error) throw error;
  return data as UserDetail;
}

/** One person's app sessions, newest first, `sessions` at a time. `before` (a session's `last_at`) pages back. */
export async function fetchAdminUserFlow(userId: string, before?: string | null, sessions = 20): Promise<UserFlowPage> {
  const { data, error } = await supabase.rpc('admin_user_flow', {
    p_user_id: userId,
    p_sessions: sessions,
    ...(before ? { p_before: before } : {}),
  });
  if (error) throw error;
  return data as unknown as UserFlowPage;
}
