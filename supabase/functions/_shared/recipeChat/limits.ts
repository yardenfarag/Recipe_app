/**
 * Pinchat's daily limits (PIN-245, ADR 046). All of it is counted on the server; the app only shows the numbers.
 *
 * - 20 questions a day, at most 10 of them with a photo.
 * - A question is counted once its first sentence has been sent. A failed answer, a photo too dark to read and a fixed
 *   emergency text don't count.
 * - A photo that isn't about cooking doesn't count the first four times in a day. From the fifth it does.
 * - Every request that reaches a model also counts as an attempt, whatever came of it: 60 a day, so answers that
 *   never count can't be asked for without end.
 *
 * A use is taken before the model is called and given back when the question turns out not to count. Two requests
 * sent at once can't both get the last question.
 */
import type { DailyAiAction } from '../core/dailyAiUsage.ts';

export const CHAT_LIMITS = {
  questions: 20,
  photos: 10,
  /** Photos turned away for free in a day. */
  freeRejectedPhotos: 4,
  attempts: 60,
  /** Recipes a cook can have suggested questions written for in a day. */
  suggestions: 30,
  votes: 100,
  reports: 10,
  /** Fixed texts from the word lists that get a usage row and a ticket in a day. The text itself is always sent. */
  fixedLogged: 30,
  /**
   * What is read aloud in Pinchat's voice in a day, in units of 100 characters (speak.ts): 8,000 characters, which is
   * every one of the day's 20 questions at twice the usual length, or all of them and a few heard again after the page
   * was reloaded (the app keeps a clip it has played, so that is rare). Not more: a reading costs about three times
   * what writing the answer does. Past it, the device's own voice reads.
   */
  spoken: 80,
} as const;

/** What the limits module needs from the counter (core/dailyAiUsage.ts), so tests can count in memory. */
export interface ChatCounter {
  reserve(action: DailyAiAction, limit: number): Promise<{ status: 'ok'; count: number; limit: number } | { status: 'limited' | 'error' }>;
  refund(action: DailyAiAction): Promise<unknown>;
  read<A extends DailyAiAction>(actions: readonly A[]): Promise<Record<A, number> | null>;
  /** No daily caps for this account (admins). */
  uncapped(): Promise<boolean>;
}

/** How many are left today. Null: no limit for this account. */
export type ChatLeft = { questions: number; photos: number } | null;

export type ChatReservation = { photo: boolean };

export type ReserveResult =
  | { ok: true; reservation: ChatReservation }
  | { ok: false; code: 'daily_limit' | 'photo_limit' | 'metering_error' };

/** Takes one question (and one photo) of today's. */
export async function reserveQuestion(counter: ChatCounter, withPhoto: boolean): Promise<ReserveResult> {
  const attempt = await counter.reserve('chat_attempt', CHAT_LIMITS.attempts);
  if (attempt.status !== 'ok') return { ok: false, code: attempt.status === 'limited' ? 'daily_limit' : 'metering_error' };

  const question = await counter.reserve('chat_question', CHAT_LIMITS.questions);
  if (question.status !== 'ok') return { ok: false, code: question.status === 'limited' ? 'daily_limit' : 'metering_error' };

  if (withPhoto) {
    const photo = await counter.reserve('chat_photo', CHAT_LIMITS.photos);
    if (photo.status !== 'ok') {
      await counter.refund('chat_question');
      return { ok: false, code: photo.status === 'limited' ? 'photo_limit' : 'metering_error' };
    }
  }
  return { ok: true, reservation: { photo: withPhoto } };
}

/**
 * - `counted`: an answer went out.
 * - `free`: nothing the cook could use went out (an error, an unreadable photo, a fixed emergency text).
 * - `rejected_photo`: the photo wasn't about cooking. Free four times a day, then counted.
 */
export type QuestionOutcome = 'counted' | 'free' | 'rejected_photo';

/** Keeps or gives back what `reserveQuestion` took. Returns whether the question counted in the end. */
export async function settleQuestion(counter: ChatCounter, reservation: ChatReservation, outcome: QuestionOutcome): Promise<boolean> {
  let counted = outcome === 'counted';
  if (outcome === 'rejected_photo') {
    const rejected = await counter.reserve('chat_rejected_photo', CHAT_LIMITS.freeRejectedPhotos);
    // Past the free ones it counts. When the counter can't be reached, the cook gets the benefit of the doubt.
    counted = rejected.status === 'limited';
  }
  if (!counted) {
    await counter.refund('chat_question');
    if (reservation.photo) await counter.refund('chat_photo');
  }
  return counted;
}

/** What is left of today, for the "3 questions left" line. Zero when the counter can't be read: the next ask finds out. */
export async function leftToday(counter: ChatCounter): Promise<ChatLeft> {
  if (await counter.uncapped()) return null;
  const counts = await counter.read(['chat_question', 'chat_photo', 'chat_attempt'] as const);
  if (!counts) return { questions: 0, photos: 0 };
  const questions = Math.max(0, Math.min(CHAT_LIMITS.questions - counts.chat_question, CHAT_LIMITS.attempts - counts.chat_attempt));
  return { questions, photos: Math.max(0, Math.min(questions, CHAT_LIMITS.photos - counts.chat_photo)) };
}

/** When today's counts start again: the next midnight, UTC. */
export function resetsAt(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}
