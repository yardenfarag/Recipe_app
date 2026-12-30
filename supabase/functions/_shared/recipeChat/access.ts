/**
 * Who Pinchat is on for (PIN-245, ADR 046): `off`, `admins`, `web` or `everyone`. One row in `recipe_chat_settings`,
 * changed on the admin page, so opening it up needs no deploy and no app update. It starts as `admins`.
 *
 * `web` is everyone in the web app and admins only in the phone apps. The app says which it is (request.ts), and one
 * that doesn't say is a phone: the builds already on phones say nothing. A phone could claim to be the web; its cook
 * would get what they get by opening the website, so this keeps a button back, it doesn't guard anything.
 *
 * The apps read the same row to show or hide the button; this is the check that counts.
 */
import type { Db } from '../core/supabaseAdmin.ts';

export const CHAT_ACCESS = ['off', 'admins', 'web', 'everyone'] as const;
export type ChatAccess = (typeof CHAT_ACCESS)[number];

/** Where the question comes from. */
export type ChatApp = 'web' | 'phone';

export function readChatAccess(value: unknown): ChatAccess {
  return (CHAT_ACCESS as readonly unknown[]).includes(value) ? value as ChatAccess : 'off';
}

/** Whether the switch lets every cook in this app use Pinchat. When it doesn't, only an admin may, and with `off` nobody. */
export function openToEveryCook(access: ChatAccess, app: ChatApp): boolean {
  return access === 'everyone' || (access === 'web' && app === 'web');
}

/** Whether this cook may use Pinchat now, from this app. Anything that can't be read is a no. */
export async function mayUseChat(admin: Db, userId: string, app: ChatApp): Promise<boolean> {
  const { data, error } = await admin.from('recipe_chat_settings').select('access').eq('id', true).maybeSingle();
  if (error) {
    console.error('[recipe-chat] access read failed', error.code ?? 'error');
    return false;
  }
  const access = readChatAccess(data?.access);
  if (openToEveryCook(access, app)) return true;
  if (access === 'off') return false;
  const { data: profile, error: profileError } = await admin.from('profiles').select('is_admin').eq('id', userId).maybeSingle();
  return !profileError && profile?.is_admin === true;
}
