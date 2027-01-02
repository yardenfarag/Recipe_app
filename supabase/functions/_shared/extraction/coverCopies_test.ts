// npx deno test -A --no-lock supabase/functions/_shared/extraction/coverCopies_test.ts
//
// PIN-258: the small copies of a recipe photo.

import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { encode as encodePng } from 'npm:fast-png@6.3.0';
import jpeg from 'npm:jpeg-js@0.4.4';

import { type CopyStore, coverCopyPaths, isPlainJpeg, makeCopies, runCoverCopies, shrink, storeCoverCopies } from './coverCopies.ts';
import { readImageSize } from './imageSize.ts';

/** Red on the left half, blue on the right. */
function halves(width: number, height: number, alpha = 255) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4 + (i % width < width / 2 ? 0 : 2)] = 255;
    data[i * 4 + 3] = alpha;
  }
  return { width, height, data };
}
const asJpeg = (width: number, height: number) => new Uint8Array(jpeg.encode(halves(width, height), 85).data);
const asPng = (width: number, height: number, alpha?: number) => encodePng({ ...halves(width, height, alpha), channels: 4, depth: 8 });
const sizes = (bytes: Uint8Array) => {
  const made = makeCopies(bytes);
  assert(made.ok, 'copies were made');
  return made.copies.map((copy) => [copy.size, readImageSize(copy.bytes)]);
};
/** The photo with an EXIF block that says how it is turned. */
function turned(bytes: Uint8Array, orientation: number): Uint8Array {
  const exif = [0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];
  return new Uint8Array([0xff, 0xd8, ...exif, ...bytes.subarray(2)]);
}

Deno.test('a tall photo gets three copies, each with its short side at the size of its place', () => {
  assertEquals(sizes(asJpeg(1080, 1920)), [
    ['card', { width: 520, height: 924 }],
    ['row', { width: 200, height: 355 }],
    ['dot', { width: 80, height: 142 }],
  ]);
  assertEquals(sizes(asPng(1600, 900)).map(([, size]) => size), [
    { width: 924, height: 520 },
    { width: 355, height: 200 },
    { width: 142, height: 80 },
  ]);
});

Deno.test('a photo is never made larger: a small one is its own copy', () => {
  const small = asJpeg(300, 400);
  const made = makeCopies(small);
  assert(made.ok);
  assertEquals(made.copies[0].bytes, small);
  assertEquals(readImageSize(made.copies[1].bytes), { width: 200, height: 267 });
  // A PNG becomes a JPEG at its own size.
  const png = makeCopies(asPng(300, 400));
  assert(png.ok);
  assertEquals([png.copies[0].bytes[0], readImageSize(png.copies[0].bytes)], [0xff, { width: 300, height: 400 }]);
});

Deno.test('shrinking averages the pixels it covers and keeps the sides where they were', () => {
  const small = shrink(halves(30, 30), 10);
  assertEquals([...small.data.subarray(0, 4)], [255, 0, 0, 255]);
  assertEquals([...small.data.subarray(36, 40)], [0, 0, 255, 255]);
  const one = shrink(halves(10, 10), 1);
  assertEquals([...one.data], [128, 0, 128, 255]);
});

Deno.test('a photo we would get wrong keeps only its full size', () => {
  const photo = asJpeg(600, 800);
  assert(isPlainJpeg(photo));
  assert(isPlainJpeg(turned(photo, 1)));
  assertEquals(makeCopies(turned(photo, 6)), { ok: false, reason: 'unsupported' });
  assertEquals(makeCopies(asPng(600, 800, 120)), { ok: false, reason: 'unsupported' }, 'see-through');
  const webp = new Uint8Array(40);
  webp.set(new TextEncoder().encode('RIFF....WEBPVP8X'));
  webp.set([0, 0, 0, 0, 0, 0, 0, 0, 87, 2, 0, 31, 3, 0], 16); // 600 x 800
  assertEquals(readImageSize(webp), { width: 600, height: 800 });
  assertEquals(makeCopies(webp), { ok: false, reason: 'unsupported' });
  assertEquals(makeCopies(photo.subarray(0, 700)).ok, false, 'cut short');
  // Only the header is read: a 12-megapixel photo is never decoded.
  const huge = photo.slice();
  for (let i = 2; i < huge.length; i++) {
    if (huge[i] === 0xff && huge[i + 1] === 0xc0) {
      huge.set([3000 >> 8, 3000 & 255, 4000 >> 8, 4000 & 255], i + 5);
      break;
    }
  }
  assertEquals(makeCopies(huge), { ok: false, reason: 'too_large' });
});

function memoryStore(files: Record<string, Uint8Array>, options: { goneAfterRead?: boolean; uploadFails?: string } = {}) {
  const store: CopyStore = {
    download: (path) => {
      const bytes = files[path] ?? null;
      if (options.goneAfterRead) delete files[path];
      return Promise.resolve(bytes);
    },
    exists: (path) => Promise.resolve(path in files),
    upload: (path, bytes) => {
      if (options.uploadFails && path.startsWith(options.uploadFails)) return Promise.reject(new Error('storage is down'));
      files[path] = bytes;
      return Promise.resolve();
    },
    remove: (paths) => {
      for (const path of paths) delete files[path];
      return Promise.resolve();
    },
  };
  return store;
}

Deno.test('the copies are stored next to the photo, the dot last', async () => {
  const files: Record<string, Uint8Array> = { 'web/a.jpg': asJpeg(600, 800) };
  assertEquals((await storeCoverCopies(memoryStore(files), 'web/a.jpg')).outcome, 'made');
  assertEquals(Object.keys(files), ['web/a.jpg', 'web/a.jpg.card.jpg', 'web/a.jpg.row.jpg', 'web/a.jpg.dot.jpg']);
  assertEquals(coverCopyPaths('web/a.jpg'), Object.keys(files).slice(1));
});

Deno.test("a cook's photo deleted while its copies were made leaves none behind", async () => {
  const files: Record<string, Uint8Array> = { 'photo/me/a.jpg': asJpeg(600, 800) };
  assertEquals((await storeCoverCopies(memoryStore(files, { goneAfterRead: true }), 'photo/me/a.jpg')).outcome, 'gone');
  assertEquals(files, {});
  assertEquals((await storeCoverCopies(memoryStore({}), 'web/none.jpg')).outcome, 'gone');
  await assertRejects(() => storeCoverCopies(memoryStore({ 'web/a.jpg': asJpeg(90, 90) }, { uploadFails: 'web/' }), 'web/a.jpg'));
});

Deno.test('a run goes on past a photo that fails, which stays queued', async () => {
  const queue = ['web/bad.jpg', 'web/odd.jpg', 'web/good.jpg'];
  const done: string[] = [];
  const store = memoryStore({ 'web/bad.jpg': asJpeg(90, 90), 'web/odd.jpg': new Uint8Array(200), 'web/good.jpg': asJpeg(90, 90) }, { uploadFails: 'web/bad' });
  const run = await runCoverCopies(store, () => Promise.resolve(queue.shift() ?? null), (path) => {
    done.push(path);
    return Promise.resolve();
  });
  assertEquals(run.counts, { failed: 1, unsupported: 1, made: 1 });
  assertEquals(run.left.map((photo) => photo.path), ['web/bad.jpg', 'web/odd.jpg']);
  assertEquals(done, ['web/odd.jpg', 'web/good.jpg']);
  assertEquals([run.last, run.finished], ['web/good.jpg', true]);
});

Deno.test('a run stops when its time is up, and says where', async () => {
  let clock = 0;
  const run = await runCoverCopies(memoryStore({}), () => Promise.resolve('web/next.jpg'), undefined, () => (clock += 25_000));
  assertEquals([run.last, run.finished], ['web/next.jpg', false]);
});
