import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import type { Db } from '../core/supabaseAdmin.ts';
import { COPY, EMAIL_LOCALES } from '../email/copy.ts';
import { NUDGE_COPY } from '../email/nudgeCopy.ts';
import { escapeHtml, renderNudgeEmail, type RenderedEmail } from '../email/render.ts';
import { sendPush, type PushMessage, type PushResult } from './expoPush.ts';
import {
  nudgeTarget,
  pushMessages,
  runNudges,
  shortTitle,
  type NudgeCandidate,
} from './nudges.ts';

const USER = '10000000-0000-4000-8000-00000000aa01';

function candidate(overrides: Partial<NudgeCandidate> = {}): NudgeCandidate {
  return {
    user_id: USER,
    email: 'cook@pinch.invalid',
    locale: 'en',
    recipe_id: null,
    recipe_title: null,
    unsubscribe_token: 'abc123',
    push_tokens: ['ExponentPushToken[aaa]'],
    email_sent: false,
    push_sent: false,
    ...overrides,
  };
}

/** Just enough of the Supabase client for runNudges. `titles`: saved translations by "<recipe id>/<language>". */
function fakeAdmin(rows: Record<string, NudgeCandidate[]>, titles: Record<string, string | Error> = {}) {
  const inserted: Record<string, unknown>[] = [];
  const deletedTokens: string[] = [];
  const admin = {
    rpc: (name: string, args: { p_kind?: string }) => {
      if (name === 'pantry_rescan_candidates') return Promise.resolve({ data: rows.pantry_rescan ?? [], error: null });
      assertEquals(name, 'nudge_candidates');
      return Promise.resolve({ data: rows[args.p_kind ?? ''] ?? [], error: null });
    },
    from: (table: string) => ({
      select: (columns: string) => {
        assertEquals([table, columns], ['recipe_translations', 'title']);
        const where: Record<string, string> = {};
        const query = {
          eq: (column: string, value: string) => {
            where[column] = value;
            return query;
          },
          maybeSingle: () => {
            const title = titles[`${where.recipe_id}/${where.language_code}`];
            if (title instanceof Error) return Promise.resolve({ data: null, error: title });
            return Promise.resolve({ data: title === undefined ? null : { title }, error: null });
          },
        };
        return query;
      },
      insert: (row: Record<string, unknown>) => {
        assertEquals(table, 'nudge_sends');
        inserted.push(row);
        return Promise.resolve({ error: null });
      },
      delete: () => ({
        in: (column: string, values: string[]) => {
          assertEquals([table, column], ['push_tokens', 'token']);
          deletedTokens.push(...values);
          return Promise.resolve({ error: null });
        },
      }),
    }),
  };
  return { admin: admin as unknown as Db, inserted, deletedTokens };
}

Deno.test('every locale has every nudge, and day3 names the recipe', () => {
  for (const locale of EMAIL_LOCALES) {
    const copy = NUDGE_COPY[locale];
    assert(Object.values(copy.pantry_rescan).every((text) => !text.includes('{')), `${locale} pantry_rescan has no placeholder`);
    for (const kind of ['day1', 'day3', 'pantry_rescan'] as const) {
      for (const [key, value] of Object.entries(copy[kind])) {
        assert(value.trim().length > 0, `${locale}.${kind}.${key} is empty`);
      }
    }
    assertStringIncludes(copy.day3.pushTitle, '{title}', `${locale} day3 push title`);
    assertStringIncludes(copy.day3.subject, '{title}', `${locale} day3 subject`);
    assert(!copy.day1.pushTitle.includes('{'), `${locale} day1 has no placeholder`);
  }
});

Deno.test('shortTitle keeps short titles and trims long ones', () => {
  assertEquals(shortTitle('  Crispy   tofu  '), 'Crispy tofu');
  const long = shortTitle('a'.repeat(100), 20);
  assertEquals(long.length, 20);
  assert(long.endsWith('…'));
  assertEquals(shortTitle(null), '');
});

Deno.test('nudgeTarget: day1 opens Snap, day3 the recipe, day3 without a recipe nothing', () => {
  assertEquals(nudgeTarget('day1', null), { path: '/add', web: 'https://pinch-app.io/app/add' });
  assertEquals(nudgeTarget('day3', 'r1'), { path: '/recipe/r1', web: 'https://pinch-app.io/app/recipe/r1' });
  assertEquals(nudgeTarget('day3', null), null);
  assertEquals(nudgeTarget('pantry_rescan', null), { path: '/pantry/scan', web: 'https://pinch-app.io/app/pantry/scan' });
});

Deno.test('the pantry reminder goes out by push and email, opening a new scan', async () => {
  const { admin, inserted } = fakeAdmin({ pantry_rescan: [candidate({ user_id: 'p1', locale: 'he' })] });
  const pushed: PushMessage[][] = [];
  const emailed: RenderedEmail[] = [];
  const result = await runNudges({
    admin,
    functionsBase: 'https://x.supabase.co',
    sendPush: (messages) => {
      pushed.push(messages);
      return Promise.resolve({ ok: messages.map((m) => m.to), unregistered: [], failed: [] });
    },
    sendEmail: (_to, email) => {
      emailed.push(email);
      return Promise.resolve('id');
    },
  });
  assertEquals(result, { email: 1, push: 1, failed: 0 });
  assertEquals(pushed[0][0].data, { url: '/pantry/scan' });
  assertEquals(pushed[0][0].title, NUDGE_COPY.he.pantry_rescan.pushTitle);
  assertStringIncludes(emailed[0].html, 'https://pinch-app.io/app/pantry/scan');
  assertEquals(emailed[0].subject, NUDGE_COPY.he.pantry_rescan.subject);
  assertEquals(inserted, [
    { user_id: 'p1', kind: 'pantry_rescan', channel: 'push' },
    { user_id: 'p1', kind: 'pantry_rescan', channel: 'email' },
  ]);
});

Deno.test('nudge emails escape the recipe title and carry the unsubscribe link', () => {
  for (const locale of EMAIL_LOCALES) {
    const email = renderNudgeEmail({
      locale,
      kind: 'day3',
      title: 'Mac & <cheese>',
      link: 'https://pinch-app.io/app/recipe/r1',
      unsubscribe: {
        page: 'https://pinch-app.io/app/unsubscribe?u=1&t=2&l=en',
        oneClick: 'https://x.supabase.co/functions/v1/email-preferences?u=1&t=2',
      },
    });
    assertStringIncludes(email.subject, 'Mac & <cheese>');
    assertStringIncludes(email.html, 'Mac &amp; &lt;cheese&gt;');
    assert(!email.html.includes('<cheese>'));
    assertStringIncludes(email.html, 'app/unsubscribe?u=1&amp;t=2&amp;l=en');
    assertStringIncludes(email.text, 'https://pinch-app.io/app/unsubscribe?u=1&t=2&l=en');
    assertStringIncludes(email.html, escapeHtml(COPY[locale].unsubscribeLink));
    assertEquals(email.unsubscribe?.oneClick, 'https://x.supabase.co/functions/v1/email-preferences?u=1&t=2');
  }
});

Deno.test('pushMessages: one per phone, opening the app path', () => {
  const messages = pushMessages('day3', 'en', 'Shakshuka', '/recipe/r1', ['ExponentPushToken[a]', 'ExponentPushToken[b]']);
  assertEquals(messages.length, 2);
  assertEquals(messages[0].title, 'Dinner tonight: Shakshuka?');
  assertEquals(messages[1].data, { url: '/recipe/r1' });
});

Deno.test('runNudges sends push and email once, records both, and drops dead tokens', async () => {
  const { admin, inserted, deletedTokens } = fakeAdmin({
    day1: [candidate({ push_tokens: ['ExponentPushToken[live]', 'ExponentPushToken[dead]'] })],
    day3: [candidate({ user_id: 'u3', recipe_id: 'r9', recipe_title: 'Lemon pasta', push_tokens: [] })],
  });
  const pushed: PushMessage[][] = [];
  const emailed: { to: string; email: RenderedEmail }[] = [];
  const result = await runNudges({
    admin,
    functionsBase: 'https://x.supabase.co',
    sendPush: (messages): Promise<PushResult> => {
      pushed.push(messages);
      return Promise.resolve({ ok: ['ExponentPushToken[live]'], unregistered: ['ExponentPushToken[dead]'], failed: [] });
    },
    sendEmail: (to, email) => {
      emailed.push({ to, email });
      return Promise.resolve('resend-id');
    },
  });

  assertEquals(result, { email: 2, push: 1, failed: 0 });
  assertEquals(pushed.length, 1);
  assertEquals(pushed[0][0].data.url, '/add');
  assertEquals(deletedTokens, ['ExponentPushToken[dead]']);
  assertEquals(inserted, [
    { user_id: USER, kind: 'day1', channel: 'push' },
    { user_id: USER, kind: 'day1', channel: 'email' },
    { user_id: 'u3', kind: 'day3', channel: 'email' },
  ]);
  assertStringIncludes(emailed[1].email.subject, 'Lemon pasta');
  assertStringIncludes(emailed[1].email.html, 'https://pinch-app.io/app/recipe/r9');
  // sendEmail turns this into the List-Unsubscribe headers.
  assertEquals(
    emailed[0].email.unsubscribe?.oneClick,
    `https://x.supabase.co/functions/v1/email-preferences?u=${USER}&t=abc123`,
  );
  assertStringIncludes(emailed[0].email.unsubscribe?.page ?? '', `app/unsubscribe?u=${USER}&t=abc123&l=en`);
});

Deno.test('day3 names the recipe in the language of the message, by push and by email', async () => {
  const day3 = (user_id: string, locale: string | null, recipe_id: string, recipe_title: string) =>
    candidate({ user_id, locale, recipe_id, recipe_title });
  const { admin, inserted } = fakeAdmin(
    {
      day3: [
        day3('hebrew', 'he', 'r1', 'White Chocolate Cheesecake Truffles'),
        // No saved language: the message is in English, so the title is too.
        day3('unknown', null, 'r2', 'שקשוקה'),
        // Never translated into Russian: its own title.
        day3('untranslated', 'ru', 'r1', 'White Chocolate Cheesecake Truffles'),
        day3('broken', 'he', 'r3', 'Lemon pasta'),
      ],
    },
    { 'r1/he': 'טראפלס עוגת גבינה ושוקולד לבן', 'r2/en': 'Shakshuka', 'r3/he': new Error('timeout') },
  );
  const pushed: string[] = [];
  const subjects: string[] = [];
  const result = await runNudges({
    admin,
    functionsBase: 'https://x.supabase.co',
    sendPush: (messages) => {
      pushed.push(messages[0].title);
      return Promise.resolve({ ok: messages.map((m) => m.to), unregistered: [], failed: [] });
    },
    sendEmail: (_to, email) => {
      subjects.push(email.subject);
      return Promise.resolve('id');
    },
  });
  const expected = [
    ['he', 'טראפלס עוגת גבינה ושוקולד לבן'],
    ['en', 'Shakshuka'],
    ['ru', 'White Chocolate Cheesecake Truffles'],
  ] as const;
  assertEquals(subjects, expected.map(([locale, title]) => NUDGE_COPY[locale].day3.subject.replace('{title}', title)));
  assertEquals(pushed, expected.map(([locale, title]) => NUDGE_COPY[locale].day3.pushTitle.replace('{title}', title)));
  // The one whose title couldn't be read waits for the next run.
  assertEquals(result, { email: 3, push: 3, failed: 1 });
  assert(!inserted.some((row) => row.user_id === 'broken'));
});

Deno.test('runNudges skips channels already sent, and keeps going after a failed email', async () => {
  const { admin, inserted } = fakeAdmin({
    day1: [
      candidate({ user_id: 'a', push_sent: true }),
      candidate({ user_id: 'b', email: null, push_tokens: [] }),
      candidate({ user_id: 'c', push_tokens: [] }),
    ],
  });
  let pushes = 0;
  let emails = 0;
  const result = await runNudges({
    admin,
    functionsBase: 'https://x.supabase.co',
    sendPush: () => {
      pushes++;
      return Promise.resolve({ ok: [], unregistered: [], failed: [] });
    },
    // The first email ('a') fails; 'b' has no address; 'c' goes out.
    sendEmail: () => (emails++ === 0 ? Promise.reject(new Error('boom')) : Promise.resolve('id')),
  });
  assertEquals(pushes, 0);
  assertEquals(result, { email: 1, push: 0, failed: 1 });
  assertEquals(inserted, [{ user_id: 'c', kind: 'day1', channel: 'email' }]);
});

Deno.test('sendPush reads Expo tickets in order', async () => {
  const fetchImpl = (_url: string | URL | Request, init?: RequestInit) => {
    const sent = JSON.parse(String(init?.body)) as PushMessage[];
    assertEquals(sent.length, 3);
    return Promise.resolve(
      new Response(
        JSON.stringify({
          data: [
            { status: 'ok', id: '1' },
            { status: 'error', details: { error: 'DeviceNotRegistered' } },
            { status: 'error', details: { error: 'MessageRateExceeded' } },
          ],
        }),
        { status: 200 },
      ),
    );
  };
  const messages = ['a', 'b', 'c'].map((t) => ({ to: t, title: 'T', body: 'B', data: { url: '/add' } }));
  const result = await sendPush(messages, { accessToken: '', fetchImpl: fetchImpl as typeof fetch });
  assertEquals(result, { ok: ['a'], unregistered: ['b'], failed: ['c'] });
});

Deno.test('sendPush counts every message as failed when Expo is down', async () => {
  const fetchImpl = () => Promise.resolve(new Response('nope', { status: 503 }));
  const result = await sendPush([{ to: 'a', title: 'T', body: 'B', data: { url: '/add' } }], {
    accessToken: '',
    fetchImpl: fetchImpl as typeof fetch,
  });
  assertEquals(result, { ok: [], unregistered: [], failed: ['a'] });
});

Deno.test('an address Resend would refuse gets no email, so it does not fail on every run', async () => {
  const { admin, inserted } = fakeAdmin({ day1: [candidate({ email: 'name.@pinch.invalid', push_tokens: [] })] });
  let emails = 0;
  const result = await runNudges({
    admin,
    functionsBase: 'https://x.supabase.co',
    sendPush: () => Promise.resolve({ ok: [], unregistered: [], failed: [] }),
    sendEmail: () => {
      emails++;
      return Promise.resolve('id');
    },
  });
  assertEquals(emails, 0);
  assertEquals(result, { email: 0, push: 0, failed: 0 });
  assertEquals(inserted, []);
});
