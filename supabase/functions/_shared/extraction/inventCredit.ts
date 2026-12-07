/**
 * invent-recipe's refunds: a credit or a guest's free import given back when no recipe came of it, or queued for
 * compensation when the refund can't be confirmed. Moved here unchanged from invent-recipe/index.ts (PIN-34).
 */
import { jsonResponse } from '../core/cors.ts';
import {
  type CreditReservation,
  type GuestExtractionReservation,
  markGuestExtractionCompensationPending,
  markSignedInExtractCompensationPending,
  refundGuestExtraction,
  refundSignedInExtract,
  refundSignedInExtractAfterFinalizeFailure,
} from '../core/quotas.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import type { Platform } from './platform.ts';

/** `needs_clarification` is sent only to apps that send `can_clarify: true` (ADR 035). */
export type JobStatus = 'full' | 'partial' | 'failed' | 'coming_soon' | 'needs_clarification';

export async function compensateSignedIn(
  admin: Db,
  userId: string,
  reservation: CreditReservation,
  reason: string,
  afterFinalizeFailure = false,
): Promise<boolean> {
  // A replay rides on a credit that already bought this recipe: there is nothing to give back.
  if (reservation.replayed) return true;
  const result = afterFinalizeFailure
    ? await refundSignedInExtractAfterFinalizeFailure(admin, userId, reservation.reservationId)
    : await refundSignedInExtract(admin, userId, reservation.reservationId, reason);
  if (result.confirmed) return true;
  await markSignedInExtractCompensationPending(
    admin,
    userId,
    reservation.reservationId,
    reason,
    result.error,
    { afterFinalizeFailure },
  );
  return false;
}

export async function compensateGuest(
  admin: Db,
  installId: string,
  reservation: GuestExtractionReservation,
  reason: string,
): Promise<boolean> {
  const result = await refundGuestExtraction(admin, installId, reservation.reservationId, reason);
  if (result.confirmed) return true;
  await markGuestExtractionCompensationPending(
    admin,
    installId,
    reservation.reservationId,
    reason,
    result.error,
  );
  return false;
}

export function compensationPendingResponse(
  platform: Platform,
  guestRemaining: number | null,
  signedInReservation: CreditReservation | null,
): Response {
  return jsonResponse(
    {
      status: 'failed' as JobStatus,
      platform,
      code: 'compensation_pending',
      message: quotaBlockMessage('metering_error'),
      compensation_pending: true,
      tokens_charged: signedInReservation ? 1 : 0,
      guest_extracts_remaining: guestRemaining,
    },
    500,
  );
}

export function quotaBlockMessage(code: string): string {
  return code === 'insufficient_credits' ? 'insufficient_credits' : 'metering_error';
}
