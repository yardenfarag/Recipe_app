/**
 * Who Pinchat is on for (PIN-245, ADR 046): `off`, `admins` or `everyone`. One row in `recipe_chat_settings`, changed
 * on the admin page, so opening it up needs no deploy and no app update. It starts as `admins`.
 *
 * The apps read the same row to show or hide the button; this is the check that counts.
 */
import type { Db } from '../core/supabaseAdmin.ts';

export const CHAT_ACCESS = ['off', 'admins', 'everyone'] as const;
export type ChatAccess = (typeof CHAT_ACCESS)[number];

export function readChatAccess(value: unknown): ChatAccess {
  return (CHAT_ACCESS as readonly unknown[]).includes(value) ? value as ChatAccess : 'off';
}

/** Whether this cook may use Pinchat now. Anything that can't be read is a no. */
export async function mayUseChat(admin: Db, userId: string): Promise<boolean> {
  const { data, error } = await admin.from('recipe_chat_settings').select('access').eq('id', true).maybeSingle();
  if (error) {
    console.error('[recipe-chat] access read failed', error.code ?? 'error');
    return false;
  }
  const access = readChatAccess(data?.access);
  if (access === 'everyone') return true;
  if (access === 'off') return false;
  const { data: profile, error: profileError } = await admin.from('profiles').select('is_admin').eq('id', userId).maybeSingle();
  return !profileError && profile?.is_admin === true;
}
