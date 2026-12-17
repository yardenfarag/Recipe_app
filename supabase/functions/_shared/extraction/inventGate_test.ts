import { assertEquals } from 'jsr:@std/assert@1';

import type { Db } from '../core/supabaseAdmin.ts';
import { runInventGate } from './inventGate.ts';

/**
 * A client that answers every query with no rows, every RPC from `rpc`, and records the usage rows it is given.
 * Enough for the daily quota and the usage log.
 */
function fakeAdmin(rpc: Record<string, unknown>) {
  const usageRows: Record<string, unknown>[] = [];
  const calls: string[] = [];
  const query = (table: string): unknown =>
    new Proxy({}, {
      get(_target, prop) {
        if (prop === 'then') {
          return (resolve: (v: unknown) => void) => resolve({ data: table === 'ai_usage_events' ? { id: 'e1' } : null, error: null });
        }
        return (...args: unknown[]) => {
          if (prop === 'insert' && table === 'ai_usage_events') usageRows.push(args[0] as Record<string, unknown>);
          return query(table);
        };
      },
    });
  const admin = {
    from: (table: string) => {
      calls.push(`from ${table}`);
      return query(table);
    },
    rpc: (name: string) => {
      calls.push(`rpc ${name}`);
      return Promise.resolve({ data: rpc[name] ?? null, error: null });
    },
  } as unknown as Db;
  return { admin, usageRows, calls };
}

const PHOTO = 'a'.repeat(100);

function gateOpts(admin: Db, keepPhoto: () => unknown) {
  return {
    admin,
    userId: 'user-1',
    guestInstallId: null,
    platform: 'photo' as const,
    url: '',
    imageBase64: PHOTO,
    imageMime: 'image/jpeg',
    contentId: null,
    meta: null,
    language: 'en',
    alreadyGated: false,
    canClarify: false,
    questionsDone: false,
    echoedDishGuess: 'Beef stew',
    started: Date.now(),
    keepPhoto,
  };
}

Deno.test('already gated and not asking: no gate, the echoed guess goes on', async () => {
  const { admin, calls } = fakeAdmin({});
  let kept = 0;
  const result = await runInventGate({ ...gateOpts(admin, () => kept++), alreadyGated: true });
  assertEquals(result, { dishGuess: 'Beef stew' });
  assertEquals(calls, []);
  assertEquals(kept, 0);
});

Deno.test('over the daily gate limit: the old 429, the photo kept, a daily_limit row logged', async () => {
  const { admin, usageRows } = fakeAdmin({ reserve_daily_ai_usage: -1 });
  let kept = 0;
  const result = await runInventGate(gateOpts(admin, () => kept++));
  if (!(result instanceof Response)) throw new Error('expected a response');
  assertEquals(result.status, 429);
  assertEquals(
    await result.text(),
    JSON.stringify({ status: 'failed', platform: 'photo', code: 'daily_limit', message: 'daily_limit' }),
  );
  assertEquals(kept, 1);
  assertEquals(usageRows.map((row) => [row.action, row.status]), [['content_gate', 'daily_limit']]);
});

Deno.test('asking only after Extract checked the food ("Guess instead?"): a limit just guesses', async () => {
  const { admin, usageRows } = fakeAdmin({ reserve_daily_ai_usage: -1 });
  let kept = 0;
  const result = await runInventGate({ ...gateOpts(admin, () => kept++), alreadyGated: true, canClarify: true });
  assertEquals(result, { dishGuess: 'Beef stew' });
  assertEquals(kept, 1);
  assertEquals(usageRows.length, 1);
  assertEquals(usageRows[0].status, 'daily_limit');
  assertEquals((usageRows[0].metadata as Record<string, unknown>).asked, false);
});
