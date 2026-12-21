import type { ChatAccess, ChatOverview, ChatReport } from '../adminRecipeChat';
import { supabase } from './client';

/** Pinchat's switch and counts (PIN-245). Admins only: the database checks. */
export async function fetchAdminChatOverview(days: number): Promise<ChatOverview> {
  const { data, error } = await supabase.rpc('admin_recipe_chat_overview', { p_days: days });
  if (error) throw error;
  return data as unknown as ChatOverview;
}

/** The reports cooks sent, newest first; `before` reads the next page. */
export async function fetchAdminChatReports(before?: string): Promise<ChatReport[]> {
  const { data, error } = await supabase.rpc('admin_recipe_chat_reports', { p_limit: 50, ...(before ? { p_before: before } : {}) });
  if (error) throw error;
  return (data ?? []) as unknown as ChatReport[];
}

/** One report's photo as a `data:` address, or null when the cook didn't include it. */
export async function fetchAdminChatReportPhoto(id: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('admin_recipe_chat_report_photo', { p_id: id });
  if (error) throw error;
  return typeof data === 'string' && data.length > 0 ? `data:image/jpeg;base64,${data}` : null;
}

export async function deleteAdminChatReport(id: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_recipe_chat_report', { p_id: id });
  if (error) throw error;
}

export async function setAdminChatAccess(access: ChatAccess): Promise<void> {
  const { error } = await supabase.rpc('admin_set_recipe_chat_access', { p_access: access });
  if (error) throw error;
}
