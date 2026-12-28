import { HttpError } from './httpError.ts';
import type { Db } from './supabaseAdmin.ts';

export type DailyAiAction =
  | 'substitution'
  | 'translation'
  | 'fridge_match'
  | 'content_gate'
  | 'remix'
  | 'extract_attempt'
  /** Background recalculation after a hand edit or written recipe (PIN-79). */
  | 'recipe_edit'
  /** One photo of a pantry scan (PIN-181). */
  | 'pantry_scan'
  /** A recipe's diet check after a change the app saved itself (PIN-77, label-recipe-diets). */
  | 'recipe_diets'
  /** One reading of an Ask Pinch ask; a clarified ask is read twice (PIN-65, ADR 045). */
  | 'ask_read'
  /** Pinchat (PIN-245, ADR 046): an answered question, one with a photo, and a photo turned away. */
  | 'chat_question'
  | 'chat_photo'
  | 'chat_rejected_photo'
  /** Every Pinchat request that reaches a model, counted or not: the ceiling on what one cook can cost in a day. */
  | 'chat_attempt'
  /** Suggested questions written for a recipe, a vote on an answer, a reported answer. */
  | 'chat_suggest'
  | 'chat_vote'
  | 'chat_report'
  /** A fixed safety text sent on the question's own words, as far as it is logged and can be voted on. */
  | 'chat_fixed'
  /** An answer read aloud in Pinchat's voice. */
  | 'chat_speak'
  /** One search of a cook's Library by meaning (PIN-118). */
  | 'library_search';

export function currentUtcDate(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Admins have no daily caps (they seed the Hub and test at volume). Their use is still counted,
 * so the RPC gets the largest int instead of skipping it. Credits still apply.
 */
export const ADMIN_DAILY_LIMIT = 2_147_483_647;

async function isAdminUser(admin: Db, userId: string): Promise<boolean> {
  const { data, error } = await admin.from('profiles').select('is_admin').eq('id', userId).maybeSingle();
  if (error) {
    // Fail closed: a lookup error keeps the normal limit.
    console.error('[dailyAiUsage] admin lookup', error);
    return false;
  }
  return data?.is_admin === true;
}

export async function reserveDailyAiUsage(
  admin: Db,
  userId: string,
  action: DailyAiAction,
  limit: number,
  usageDate = currentUtcDate(),
): Promise<'ok' | 'limited' | 'error'> {
  const effectiveLimit = (await isAdminUser(admin, userId)) ? ADMIN_DAILY_LIMIT : limit;
  const { data, error } = await admin.rpc('reserve_daily_ai_usage', {
    p_user_id: userId,
    p_action: action,
    p_usage_date: usageDate,
    p_limit: effectiveLimit,
  });
  if (error) {
    console.error('[dailyAiUsage] reserve_daily_ai_usage', error);
    return 'error';
  }
  return Number(data) < 0 ? 'limited' : 'ok';
}

/**
 * Like `reserveDailyAiUsage`, but says how many uses today now stands at (this one included), for a "3 left" line.
 * `limited` when the cap was already reached; `error` when the counter can't be reached.
 */
export async function reserveDailyAiUsageCount(
  admin: Db,
  userId: string,
  action: DailyAiAction,
  limit: number,
  usageDate = currentUtcDate(),
): Promise<{ status: 'ok'; count: number; limit: number } | { status: 'limited' | 'error' }> {
  const effectiveLimit = (await isAdminUser(admin, userId)) ? ADMIN_DAILY_LIMIT : limit;
  const { data, error } = await admin.rpc('reserve_daily_ai_usage', {
    p_user_id: userId,
    p_action: action,
    p_usage_date: usageDate,
    p_limit: effectiveLimit,
  });
  if (error) {
    console.error('[dailyAiUsage] reserve_daily_ai_usage', error);
    return { status: 'error' };
  }
  const count = Number(data);
  return count < 0 ? { status: 'limited' } : { status: 'ok', count, limit: effectiveLimit };
}

/** Today's count for each of `actions` (0 when there is none yet). Null when the counter can't be read. */
export async function readDailyAiUsage<A extends DailyAiAction>(
  admin: Db,
  userId: string,
  actions: readonly A[],
  usageDate = currentUtcDate(),
): Promise<Record<A, number> | null> {
  const { data, error } = await admin
    .from('ai_usage_daily')
    .select('action, usage_count')
    .eq('user_id', userId)
    .eq('usage_date', usageDate)
    .in('action', [...actions]);
  if (error) {
    console.error('[dailyAiUsage] read', error);
    return null;
  }
  const counts = Object.fromEntries(actions.map((action) => [action, 0])) as Record<A, number>;
  for (const row of data ?? []) {
    if ((actions as readonly string[]).includes(row.action)) counts[row.action as A] = Number(row.usage_count) || 0;
  }
  return counts;
}

/** Whether the daily caps are lifted for this account (admins). A failed lookup is "no". */
export function hasNoDailyCaps(admin: Db, userId: string): Promise<boolean> {
  return isAdminUser(admin, userId);
}

export async function refundDailyAiUsage(
  admin: Db,
  userId: string,
  action: DailyAiAction,
  usageDate: string,
): Promise<boolean> {
  const { data, error } = await admin.rpc('refund_daily_ai_usage', {
    p_user_id: userId,
    p_action: action,
    p_usage_date: usageDate,
  });
  if (error) console.error('[dailyAiUsage] refund_daily_ai_usage', error);
  return !error && data === true;
}

/** The bodies translate-recipe, suggest-substitution and match-fridge already send. */
const DAILY_LIMIT = new HttpError(429, 'daily_limit', 'daily_limit');
const METERING_ERROR = new HttpError(500, 'metering_error', 'metering_error');

export interface DailyAiUsageOptions {
  usageDate?: string;
  /** Thrown when the cap is reached. Default: 429 `{ status: 'failed', code: 'daily_limit', message: 'daily_limit' }`. */
  limited?: HttpError;
  /** Thrown when the counter can't be reached. Default: 500 `{ ..., code: 'metering_error', message: 'metering_error' }`. */
  meteringError?: HttpError;
  /** Runs before `limited` is thrown, e.g. to log the refused call. */
  onLimited?: () => Promise<unknown>;
}

/**
 * Reserves one of today's `limit` uses of `action`, runs `work`, and gives the use back if `work` throws (an
 * `HttpError` included). Handlers write no refund code (ADR 024 §3). The refund finishes before the error goes on.
 */
export async function withDailyAiUsage<T>(
  admin: Db,
  userId: string,
  action: DailyAiAction,
  limit: number,
  work: () => Promise<T>,
  options: DailyAiUsageOptions = {},
): Promise<T> {
  const usageDate = options.usageDate ?? currentUtcDate();
  const reserved = await reserveDailyAiUsage(admin, userId, action, limit, usageDate);
  if (reserved === 'limited') {
    await options.onLimited?.();
    throw options.limited ?? DAILY_LIMIT;
  }
  if (reserved === 'error') throw options.meteringError ?? METERING_ERROR;
  try {
    return await work();
  } catch (err) {
    await refundDailyAiUsage(admin, userId, action, usageDate);
    throw err;
  }
}

export async function reserveGuestDailyAiUsage(
  admin: Db,
  installId: string,
  action: DailyAiAction,
  limit: number,
  usageDate = currentUtcDate(),
): Promise<'ok' | 'limited' | 'error'> {
  const { data, error } = await admin.rpc('reserve_guest_daily_ai_usage', {
    p_install_id: installId,
    p_action: action,
    p_usage_date: usageDate,
    p_limit: limit,
  });
  if (error) {
    console.error('[dailyAiUsage] reserve_guest_daily_ai_usage', error);
    return 'error';
  }
  return Number(data) < 0 ? 'limited' : 'ok';
}

export async function refundGuestDailyAiUsage(
  admin: Db,
  installId: string,
  action: DailyAiAction,
  usageDate: string,
): Promise<boolean> {
  const { data, error } = await admin.rpc('refund_guest_daily_ai_usage', {
    p_install_id: installId,
    p_action: action,
    p_usage_date: usageDate,
  });
  if (error) console.error('[dailyAiUsage] refund_guest_daily_ai_usage', error);
  return !error && data === true;
}
