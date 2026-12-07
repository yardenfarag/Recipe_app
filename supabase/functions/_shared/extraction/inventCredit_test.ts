import { assertEquals } from 'jsr:@std/assert@1';

import type { CreditReservation } from '../core/quotas.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { compensateSignedIn, compensationPendingResponse, quotaBlockMessage } from './inventCredit.ts';

/** A client that records every RPC and answers each with `answer(name)`. Table reads find no rows. */
function recordingAdmin(answer: (name: string) => { data: unknown; error: unknown }) {
  const calls: string[] = [];
  const noRows: unknown = new Proxy({}, {
    get: (_target, prop) =>
      prop === 'then' ? (resolve: (v: unknown) => void) => resolve({ data: null, error: null }) : () => noRows,
  });
  const admin = {
    from: () => noRows,
    rpc: (name: string) => {
      calls.push(name);
      return Promise.resolve(answer(name));
    },
  } as unknown as Db;
  return { admin, calls };
}

const reservation = (replayed: boolean) => ({ reservationId: 'res-1', replayed } as unknown as CreditReservation);

Deno.test('a replayed credit has nothing to give back: no refund is attempted', async () => {
  const { admin, calls } = recordingAdmin(() => ({ data: null, error: null }));
  assertEquals(await compensateSignedIn(admin, 'user-1', reservation(true), 'no_recipe_found'), true);
  assertEquals(calls, []);
});

Deno.test('a refund that fails is queued for compensation, and reported as not refunded', async () => {
  const { admin, calls } = recordingAdmin((name) =>
    name === 'refund_recipe_credit' ? { data: null, error: { message: 'down' } } : { data: true, error: null }
  );
  assertEquals(await compensateSignedIn(admin, 'user-1', reservation(false), 'no_recipe_found'), false);
  assertEquals(calls, ['refund_recipe_credit', 'mark_recipe_credit_compensation_pending']);
});

Deno.test('after a failed finalize, the refund and the queue are the after-finalize ones', async () => {
  const { admin, calls } = recordingAdmin(() => ({ data: null, error: { message: 'down' } }));
  assertEquals(await compensateSignedIn(admin, 'user-1', reservation(false), 'finalize_failed', true), false);
  assertEquals(calls.at(-1), 'mark_recipe_credit_compensation_after_finalize_failure');
});

Deno.test('the compensation-pending answer keeps its shape', async () => {
  const res = compensationPendingResponse('photo', 2, reservation(false));
  assertEquals(res.status, 500);
  assertEquals(
    await res.text(),
    JSON.stringify({
      status: 'failed',
      platform: 'photo',
      code: 'compensation_pending',
      message: 'metering_error',
      compensation_pending: true,
      tokens_charged: 1,
      guest_extracts_remaining: 2,
    }),
  );
  const guest = await compensationPendingResponse('web', null, null).json();
  assertEquals(guest.tokens_charged, 0);
});

Deno.test('quota messages: only insufficient_credits has its own', () => {
  assertEquals(quotaBlockMessage('insufficient_credits'), 'insufficient_credits');
  assertEquals(quotaBlockMessage('metering_error'), 'metering_error');
  assertEquals(quotaBlockMessage('anything'), 'metering_error');
});
