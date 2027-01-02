/**
 * Small copies of a recipe photo (PIN-258, ADR 058), so a card or a 30-pixel circle doesn't load the full one.
 *
 * make-cover-copies runs this on the photos the database queued, and backfill-cover-copies on those from before the
 * queue. The copies sit next to the photo: web/abc.jpg gets web/abc.jpg.card.jpg, .row.jpg and .dot.jpg. The apps work
 * the addresses out (shared/lib/coverSizes.ts) and show the full photo where there is no copy, so a photo we leave
 * alone costs nothing but the saving.
 *
 * It is not part of an import: reading a photo in plain JavaScript takes a good part of the 2 seconds of computing a
 * function gets, and extract-recipe has its memory full of video.
 */

import { decode as decodePng } from 'npm:fast-png@6.3.0';
import jpeg from 'npm:jpeg-js@0.4.4';

import type { Db } from '../core/supabaseAdmin.ts';
import { toRgba } from '../recipes/recipeImage.ts';
import { readImageSize, shortSide } from './imageSize.ts';

const BUCKET = 'recipe-thumbnails';
/** The same limit as photoCover.ts: reading a bigger photo could pass the function's computing time. */
const MAX_PIXELS = 5_000_000;

/**
 * Largest first: each is made from the one before, and the database takes the last one as "all are there".
 * `short` is the short side in pixels: the longer side follows, and the frame crops it.
 */
export const COVER_COPIES = [
  // A card is up to 260 pixels wide on a computer and 180 on a phone, on screens 2 to 3 times as sharp.
  { size: 'card', short: 520, quality: 68 },
  // A 72-pixel row.
  { size: 'row', short: 200, quality: 70 },
  // A 30-pixel circle.
  { size: 'dot', short: 80, quality: 70 },
] as const;

export type CoverCopySize = (typeof COVER_COPIES)[number]['size'];

export const coverCopyPath = (path: string, size: CoverCopySize): string => `${path}.${size}.jpg`;
export const coverCopyPaths = (path: string): string[] => COVER_COPIES.map(({ size }) => coverCopyPath(path, size));

interface Pixels {
  width: number;
  height: number;
  /** RGBA. */
  data: Uint8Array;
}

/** Why a photo keeps only its full size. */
export type NoCopiesReason = 'too_large' | 'unsupported' | 'unreadable';
export type CopiesResult =
  | { ok: true; copies: { size: CoverCopySize; bytes: Uint8Array }[] }
  | { ok: false; reason: NoCopiesReason };

/**
 * What the decoder would get wrong, from a JPEG's header: a photo stored on its side (it ignores the EXIF rotation
 * that browsers apply) and print colours (CMYK).
 */
export function isPlainJpeg(b: Uint8Array): boolean {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff || b[i + 1] === 0xff) {
      i++;
      continue;
    }
    const marker = b[i + 1];
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      i += 2;
      continue;
    }
    const length = (b[i + 2] << 8) | b[i + 3];
    if (marker === 0xe1 && exifOrientation(b.subarray(i + 4, i + 2 + length)) !== 1) return false;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return b[i + 9] !== 4;
    i += 2 + length;
  }
  return false;
}

/** 1 (upright) when it doesn't say. */
function exifOrientation(block: Uint8Array): number {
  if (block.length < 16 || String.fromCharCode(...block.subarray(0, 4)) !== 'Exif') return 1;
  const view = new DataView(block.buffer, block.byteOffset + 6, block.length - 6);
  const little = view.getUint16(0) === 0x4949;
  const start = view.getUint32(4, little);
  if (start + 2 > view.byteLength) return 1;
  const count = view.getUint16(start, little);
  for (let n = 0; n < count; n++) {
    const at = start + 2 + n * 12;
    if (at + 12 > view.byteLength) break;
    if (view.getUint16(at, little) === 0x0112) return view.getUint16(at + 8, little) || 1;
  }
  return 1;
}

function readPixels(bytes: Uint8Array): Pixels | NoCopiesReason {
  const size = readImageSize(bytes);
  if (!size) return 'unsupported';
  if (size.width * size.height > MAX_PIXELS) return 'too_large';
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      if (!isPlainJpeg(bytes)) return 'unsupported';
      const { width, height, data } = jpeg.decode(bytes, {
        useTArray: true,
        formatAsRGBA: true,
        maxResolutionInMP: MAX_PIXELS / 1_000_000,
        maxMemoryUsageInMB: 128,
      });
      return { width, height, data };
    }
    if (bytes[0] !== 0x89) return 'unsupported';
    const png = decodePng(bytes);
    const data = toRgba(png);
    if (!data) return 'unsupported';
    // A JPEG has no see-through parts: they would turn black.
    for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return 'unsupported';
    return { width: png.width, height: png.height, data };
  } catch {
    return 'unreadable';
  }
}

/** The photo with its short side at `short`, each pixel the average of those it covers. Never makes it larger. */
export function shrink(image: Pixels, short: number): Pixels {
  const scale = short / Math.min(image.width, image.height);
  if (scale >= 1) return image;
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const across = spans(image.width, width);
  const down = spans(image.height, height);

  const sums = new Float32Array(width * 3);
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    sums.fill(0);
    const rows = down[y];
    for (let r = 0; r < rows.weights.length; r++) {
      const rowStart = (rows.start + r) * image.width;
      for (let x = 0; x < width; x++) {
        const { start, weights } = across[x];
        let red = 0, green = 0, blue = 0;
        for (let c = 0; c < weights.length; c++) {
          const at = (rowStart + start + c) * 4;
          red += image.data[at] * weights[c];
          green += image.data[at + 1] * weights[c];
          blue += image.data[at + 2] * weights[c];
        }
        sums[x * 3] += red * rows.weights[r];
        sums[x * 3 + 1] += green * rows.weights[r];
        sums[x * 3 + 2] += blue * rows.weights[r];
      }
    }
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      data[at] = Math.round(sums[x * 3]);
      data[at + 1] = Math.round(sums[x * 3 + 1]);
      data[at + 2] = Math.round(sums[x * 3 + 2]);
      data[at + 3] = 255;
    }
  }
  return { width, height, data };
}

/** For each new pixel, the old ones under it and how much of it each covers. */
function spans(from: number, to: number): { start: number; weights: number[] }[] {
  const step = from / to;
  return Array.from({ length: to }, (_, i) => {
    const begin = i * step;
    const end = Math.min(from, begin + step);
    const start = Math.floor(begin);
    const weights: number[] = [];
    for (let p = start; p < end - 1e-6; p++) weights.push((Math.min(end, p + 1) - Math.max(begin, p)) / (end - begin));
    return { start, weights };
  });
}

/** The three copies of a photo, largest first. A JPEG already as small as a copy is used as it is. */
export function makeCopies(bytes: Uint8Array): CopiesResult {
  const pixels = readPixels(bytes);
  if (typeof pixels === 'string') return { ok: false, reason: pixels };
  const isJpeg = bytes[0] === 0xff;
  let current = pixels;
  const copies = COVER_COPIES.map(({ size, short, quality }) => {
    if (isJpeg && shortSide(pixels) <= short) return { size, bytes };
    current = shrink(current, short);
    return { size, bytes: new Uint8Array(jpeg.encode(current, quality).data) };
  });
  return { ok: true, copies };
}

/** Storage, passed in so this is tested without it. */
export interface CopyStore {
  /** Null when the photo is gone. Throws when Storage doesn't answer. */
  download(path: string): Promise<Uint8Array | null>;
  /** Throws when Storage doesn't answer. */
  exists(path: string): Promise<boolean>;
  /** Throws on failure. */
  upload(path: string, bytes: Uint8Array): Promise<void>;
  remove(paths: string[]): Promise<void>;
}

export type CopyOutcome = 'made' | 'gone' | NoCopiesReason;

/** Makes and stores one photo's copies. `workMs`: the computing it took. Throws when Storage fails: try again later. */
export async function storeCoverCopies(store: CopyStore, path: string): Promise<{ outcome: CopyOutcome; workMs: number }> {
  const bytes = await store.download(path);
  if (!bytes) return { outcome: 'gone', workMs: 0 };
  const started = performance.now();
  const result = makeCopies(bytes);
  const workMs = Math.round(performance.now() - started);
  if (!result.ok) return { outcome: result.reason, workMs };
  for (const copy of result.copies) await store.upload(coverCopyPath(path, copy.size), copy.bytes);
  // A cook may have deleted their photo, or their account, in the meantime: nothing of it may stay behind.
  if (path.startsWith('photo/') && !(await store.exists(path))) {
    await store.remove(coverCopyPaths(path));
    return { outcome: 'gone', workMs };
  }
  return { outcome: 'made', workMs };
}

export function copyStore(admin: Db): CopyStore {
  const bucket = admin.storage.from(BUCKET);
  const exists = async (path: string): Promise<boolean> => {
    const { data, error } = await bucket.exists(path);
    if (data) return true;
    // A missing file is a 400 or 404, depending on Storage's version. Anything else isn't an answer.
    const status = Number((error as { status?: unknown } | null)?.status);
    if (error && status !== 400 && status !== 404) throw new Error(`lookup failed: ${error.message}`);
    return false;
  };
  return {
    exists,
    async download(path) {
      const { data, error } = await bucket.download(path);
      if (data) return new Uint8Array(await data.arrayBuffer());
      if (!(await exists(path))) return null;
      throw new Error(`download failed: ${error?.message ?? 'no data'}`);
    },
    async upload(path, bytes) {
      const { error } = await bucket.upload(path, bytes, {
        contentType: 'image/jpeg',
        cacheControl: '31536000',
        upsert: true,
      });
      if (error) throw new Error(`upload failed: ${error.message}`);
    },
    async remove(paths) {
      const { error } = await bucket.remove(paths);
      if (error) throw new Error(`remove failed: ${error.message}`);
    },
  };
}

/**
 * Computing after which a call takes no more photos. A function gets 2 seconds, and a large photo takes about half of one
 * on a laptop, so that is one large photo in a call, or several small ones.
 */
const WORK_BUDGET_MS = 250;

export interface CopiesRun {
  counts: Partial<Record<CopyOutcome | 'failed', number>>;
  workMs: number;
  /** Photos that keep only their full size, and why. */
  left: { path: string; reason: string }[];
  /** The last photo looked at. */
  last: string | null;
  /** There was nothing more to take. */
  finished: boolean;
}

/** Takes photos from `next` until there are none or the computing time is used. One that fails doesn't stop the rest. */
export async function runCoverCopies(
  store: CopyStore,
  next: () => Promise<string | null>,
  done: (path: string) => Promise<void> = () => Promise.resolve(),
  now: () => number = Date.now,
): Promise<CopiesRun> {
  const stopAt = now() + 60_000;
  const run: CopiesRun = { counts: {}, workMs: 0, left: [], last: null, finished: false };
  while (run.workMs < WORK_BUDGET_MS && now() < stopAt) {
    const path = await next();
    if (!path) {
      run.finished = true;
      break;
    }
    run.last = path;
    let outcome: CopyOutcome | 'failed' = 'failed';
    try {
      const made = await storeCoverCopies(store, path);
      outcome = made.outcome;
      run.workMs += made.workMs;
      if (outcome !== 'made') run.left.push({ path, reason: outcome });
      await done(path);
    } catch (error) {
      outcome = 'failed';
      run.left.push({ path, reason: (error instanceof Error ? error.message : String(error)).slice(0, 200) });
    }
    run.counts[outcome] = (run.counts[outcome] ?? 0) + 1;
  }
  return run;
}
