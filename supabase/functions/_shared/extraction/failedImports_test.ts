import { assertEquals } from 'jsr:@std/assert@1';

import type { Db } from '../core/supabaseAdmin.ts';
import { closeWorkedImport, failedImportKey, failedImportUrl, recordFailedImport } from './failedImports.ts';

const reel = { userId: 'cook', platform: 'instagram' as const, url: 'https://www.instagram.com/reel/DhM/?igsh=who', contentId: 'DhM' };
const page = { userId: 'cook', platform: 'web' as const, url: 'https://www.Food.example/cake/?utm_source=x&p=7#top', contentId: null };

/** Records the calls; `fail` makes every one of them throw. */
function fakeAdmin(fail = false) {
  const calls: Array<[string, Record<string, unknown>]> = [];
  const update = (values: Record<string, unknown>) => {
    const filters: Record<string, unknown> = {};
    const query = {
      eq(column: string, value: unknown) {
        filters[column] = value;
        return query;
      },
      then(done: (r: { error: null }) => void) {
        calls.push(['update', { ...filters, to: values.status }]);
        done({ error: null });
      },
    };
    return query;
  };
  const admin = {
    rpc(name: string, args: Record<string, unknown>) {
      if (fail) throw new Error('down');
      calls.push([name, args]);
      return Promise.resolve({ error: null });
    },
    from() {
      if (fail) throw new Error('down');
      return { update };
    },
  };
  return { admin: admin as unknown as Db, calls };
}

Deno.test('the same post or page is one case, and the sharer is not in the link we keep', () => {
  assertEquals(failedImportKey(reel), 'instagram:DhM');
  assertEquals(failedImportUrl(reel).includes('igsh'), false);
  assertEquals(failedImportKey(page), failedImportKey({ ...page, url: 'https://food.example/cake?p=7' }));
  assertEquals(failedImportUrl(page), page.url);
});

Deno.test('photos, typed texts and unknown links are never kept', () => {
  assertEquals(failedImportKey({ platform: 'photo', url: '', contentId: null }), null);
  assertEquals(failedImportKey({ platform: 'text', url: '', contentId: null }), null);
  assertEquals(failedImportKey({ platform: 'photo', url: 'https://x.example/a.jpg', contentId: null }), null);
  assertEquals(failedImportKey({ ...page, url: `https://x.example/${'a'.repeat(3000)}` }), null);
});

Deno.test('a link that could not be read is recorded with its reason and language', async () => {
  const { admin, calls } = fakeAdmin();
  await recordFailedImport(admin, reel, { code: 'instagram_age_restricted', error: 'x'.repeat(900), language: 'he' });
  assertEquals(calls.length, 1);
  const [name, args] = calls[0];
  assertEquals(name, 'record_failed_import');
  assertEquals([args.p_link_key, args.p_failure_code, args.p_language], ['instagram:DhM', 'instagram_age_restricted', 'he']);
  assertEquals((args.p_error_message as string).length, 500);
});

Deno.test('a wrong link, or nobody signed in, is not a case', async () => {
  const { admin, calls } = fakeAdmin();
  await recordFailedImport(admin, page, { code: 'invalid_url', error: '', language: null });
  await recordFailedImport(admin, page, { code: 'not_a_webpage', error: '', language: null });
  await recordFailedImport(admin, { ...page, userId: null }, { code: 'site_busy', error: '', language: null });
  assertEquals(calls, []);
});

Deno.test("a later success closes only the cook's open case for that link", async () => {
  const { admin, calls } = fakeAdmin();
  await closeWorkedImport(admin, reel);
  assertEquals(calls, [['update', { user_id: 'cook', link_key: 'instagram:DhM', status: 'open', to: 'worked' }]]);
});

Deno.test('an import never fails because its case could not be written', async () => {
  const { admin } = fakeAdmin(true);
  await recordFailedImport(admin, reel, { code: 'site_busy', error: '', language: null });
  await closeWorkedImport(admin, reel);
});
