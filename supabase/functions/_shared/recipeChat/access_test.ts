import { assertEquals } from 'jsr:@std/assert@1';

import type { Db } from '../core/supabaseAdmin.ts';
import { type ChatApp, mayUseChat, openToEveryCook, readChatAccess } from './access.ts';

const COOK = '10000000-0000-4000-8000-000000000001';

/** A database with the switch at `access`, and one cook who is or isn't an admin. `fail` breaks the read of that table. */
function db(access: unknown, isAdmin: boolean, fail?: 'recipe_chat_settings' | 'profiles'): Db {
  return {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve(
              table === fail
                ? { data: null, error: { code: 'XX000' } }
                : { data: table === 'recipe_chat_settings' ? { access } : { is_admin: isAdmin }, error: null },
            ),
        }),
      }),
    }),
  } as unknown as Db;
}

Deno.test('a value the switch does not know reads as off', () => {
  for (const known of ['off', 'admins', 'web', 'everyone']) assertEquals(readChatAccess(known), known);
  for (const other of ['', 'Everyone', 'phones', null, undefined, 1, true]) assertEquals(readChatAccess(other), 'off');
});

Deno.test('"web" opens the web app and leaves the phones to admins', () => {
  assertEquals(openToEveryCook('web', 'web'), true);
  assertEquals(openToEveryCook('web', 'phone'), false);
  for (const app of ['web', 'phone'] as ChatApp[]) {
    assertEquals(openToEveryCook('everyone', app), true);
    assertEquals(openToEveryCook('admins', app), false);
    assertEquals(openToEveryCook('off', app), false);
  }
});

Deno.test('who may use Pinchat, by the switch, the app and the account', async () => {
  const may = (access: unknown, app: ChatApp, isAdmin: boolean) => mayUseChat(db(access, isAdmin), COOK, app);
  // [switch, app, an ordinary cook, an admin]
  const cases: [string, ChatApp, boolean, boolean][] = [
    ['off', 'web', false, false],
    ['off', 'phone', false, false],
    ['admins', 'web', false, true],
    ['admins', 'phone', false, true],
    ['web', 'web', true, true],
    ['web', 'phone', false, true],
    ['everyone', 'web', true, true],
    ['everyone', 'phone', true, true],
  ];
  for (const [access, app, cook, admin] of cases) {
    assertEquals(await may(access, app, false), cook, `${access}, ${app}, a cook`);
    assertEquals(await may(access, app, true), admin, `${access}, ${app}, an admin`);
  }
});

Deno.test('a switch or an account that cannot be read is a no', async () => {
  assertEquals(await mayUseChat(db('everyone', true, 'recipe_chat_settings'), COOK, 'web'), false);
  assertEquals(await mayUseChat(db('admins', true, 'profiles'), COOK, 'web'), false);
  assertEquals(await mayUseChat(db('sometimes', true), COOK, 'web'), false);
});
