import { assertEquals, assertRejects, assertThrows } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { changeCookPhoto, ownPhotoPath, parseCookPhotoRequest } from './cookPhoto.ts';

const USER = '10000000-0000-4000-8000-000000000001';
const RECIPE = '20000000-0000-4000-8000-000000000001';
const JPEG = btoa('\xff\xd8\xff' + 'x'.repeat(6000));
const fileUrl = (file: string, user = USER) =>
  `https://p.supabase.co/storage/v1/object/public/recipe-thumbnails/photo/${user}/${file}`;
/** A photo goes with its small copies (PIN-258). */
const withCopies = (path: string) => [path, `${path}.card.jpg`, `${path}.row.jpg`, `${path}.dot.jpg`];

/** One recipe with one last cook; records what is written and which files are deleted. */
function stubDb(opts: { cook: { id: string; photo_url: string | null } | null; updateFails?: boolean }) {
  const updates: unknown[] = [];
  const removed: string[] = [];
  let photo = opts.cook?.photo_url ?? null;
  const db = {
    from(table: string) {
      let update: { photo_url: string | null } | null = null;
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'not', 'order', 'limit', 'maybeSingle']) chain[method] = () => chain;
      chain.update = (row: { photo_url: string | null }) => {
        update = row;
        return chain;
      };
      chain.then = (resolve: (value: unknown) => unknown) => {
        if (update) {
          if (opts.updateFails) return Promise.resolve({ data: null, error: { message: 'down' } }).then(resolve);
          updates.push(update);
          photo = update.photo_url;
          return Promise.resolve({ data: null, error: null }).then(resolve);
        }
        const data = table === 'recipe_cooks' ? opts.cook : { cook_photo_url: photo, cook_photo_is_cover: false };
        return Promise.resolve({ data, error: null }).then(resolve);
      };
      return chain;
    },
    storage: {
      from: () => ({
        remove: (paths: string[]) => {
          removed.push(...paths);
          return Promise.resolve({ error: null });
        },
      }),
    },
  };
  return { db: db as unknown as Db, updates, removed };
}

const add = { action: 'add', recipeId: RECIPE, photo: { base64: JPEG, mime: 'image/jpeg' } } as const;
const stored = () => Promise.resolve(fileUrl('new.jpg'));
const code = (error: unknown) => (error instanceof HttpError ? error.code : String(error));

Deno.test('parseCookPhotoRequest takes a photo by its bytes and refuses anything else', () => {
  assertEquals(parseCookPhotoRequest({ action: 'add', recipe_id: RECIPE, image_base64: JPEG }), add);
  assertEquals(parseCookPhotoRequest({ action: 'remove', recipe_id: RECIPE }), { action: 'remove', recipeId: RECIPE });
  const fails = (body: unknown, expected: string) =>
    assertEquals(code(assertThrows(() => parseCookPhotoRequest(body))), expected);
  fails(null, 'invalid_request');
  fails({ action: 'add', recipe_id: 'nope', image_base64: JPEG }, 'invalid_request');
  fails({ action: 'add', recipe_id: RECIPE, image_base64: btoa('<svg>' + 'x'.repeat(6000)) }, 'invalid_photo');
  fails({ action: 'add', recipe_id: RECIPE }, 'invalid_photo');
  fails({ action: 'share', recipe_id: RECIPE }, 'invalid_action');
});

Deno.test('ownPhotoPath finds only files in the person\'s own folder', () => {
  assertEquals(ownPhotoPath(fileUrl('a.jpg'), USER), `photo/${USER}/a.jpg`);
  assertEquals(ownPhotoPath(fileUrl('a.jpg', 'someone-else'), USER), null);
  assertEquals(ownPhotoPath(fileUrl('../x/a.jpg'), USER), null);
  assertEquals(ownPhotoPath('https://elsewhere.com/a.jpg', USER), null);
  assertEquals(ownPhotoPath(null, USER), null);
});

Deno.test('a new photo replaces the old one and deletes its file', async () => {
  const { db, updates, removed } = stubDb({ cook: { id: 'c1', photo_url: fileUrl('old.jpg') } });
  const shown = await changeCookPhoto(db, USER, add, stored);
  assertEquals(updates, [{ photo_url: fileUrl('new.jpg') }]);
  assertEquals(removed, withCopies(`photo/${USER}/old.jpg`));
  assertEquals(shown.cook_photo_url, fileUrl('new.jpg'));
});

Deno.test('a recipe that was never cooked takes no photo', async () => {
  const { db, updates } = stubDb({ cook: null });
  let uploaded = false;
  const error = await assertRejects(() =>
    changeCookPhoto(db, USER, add, () => {
      uploaded = true;
      return stored();
    })
  );
  assertEquals([code(error), uploaded, updates.length], ['not_cooked', false, 0]);
});

Deno.test('a photo that could not be recorded leaves no file behind', async () => {
  const { db, removed } = stubDb({ cook: { id: 'c1', photo_url: fileUrl('old.jpg') }, updateFails: true });
  assertEquals(code(await assertRejects(() => changeCookPhoto(db, USER, add, stored))), 'server_error');
  assertEquals(removed, withCopies(`photo/${USER}/new.jpg`));
});

Deno.test('a failed upload changes nothing', async () => {
  const { db, updates, removed } = stubDb({ cook: { id: 'c1', photo_url: fileUrl('old.jpg') } });
  const error = await assertRejects(() => changeCookPhoto(db, USER, add, () => Promise.resolve(undefined)));
  assertEquals([code(error), updates.length, removed.length], ['server_error', 0, 0]);
});

Deno.test('removing clears the photo and deletes its file; with none it is a no-op', async () => {
  const some = stubDb({ cook: { id: 'c1', photo_url: fileUrl('old.jpg') } });
  assertEquals(await changeCookPhoto(some.db, USER, { action: 'remove', recipeId: RECIPE }), {
    cook_photo_url: null,
    cook_photo_is_cover: false,
  });
  assertEquals([some.updates, some.removed], [[{ photo_url: null }], withCopies(`photo/${USER}/old.jpg`)]);
  const none = stubDb({ cook: null });
  await changeCookPhoto(none.db, USER, { action: 'remove', recipeId: RECIPE });
  assertEquals([none.updates, none.removed], [[], []]);
});
