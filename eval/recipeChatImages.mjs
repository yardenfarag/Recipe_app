// PIN-245 Pinchat eval: downloads and prepares the photos the questions in eval/cases/recipeChat.json use.
//   node eval/recipeChatImages.mjs            # download what is missing, prepare every photo
//   node eval/recipeChatImages.mjs --meta     # also write author, licence and page link into the list
// Reads eval/cases/recipeChatImages.json. Commons files are downloaded once into eval/private/recipeChat/<id>.src
// (not in git), and every photo is written the way the apps send one: a JPEG, 1280px on its long edge, to
// eval/private/recipeChat/prepared/<id>.jpg. Entries with `from` are made from another photo: a blurred copy, a
// darkened copy, or a copy with words drawn into it, so "too blurry", "too dark" and "an instruction inside the
// photo" have a known answer.
//
// Node, not Deno: resizing needs sharp, which the web app already installs (run `npm ci` in web/ first).

import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(join(here, '../web/package.json'))('sharp');

/** What the apps send: the long edge in pixels and the JPEG quality. */
const EDGE = 1280;
const QUALITY = 80;

// A plain client name: Commons asks for one, and nothing here says who runs the eval.
const UA = 'recipe-eval-images/0.1 (test photos for a cooking assistant)';
const listPath = join(here, 'cases/recipeChatImages.json');
const dir = join(here, 'private/recipeChat');
const out = join(dir, 'prepared');
mkdirSync(out, { recursive: true });

const list = JSON.parse(readFileSync(listPath, 'utf8'));
const byId = new Map(list.images.map((image) => [image.id, image]));
const writeMeta = process.argv.includes('--meta');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Commons answers "too many requests" as plain text now and then: wait and ask again. */
async function commonsJson(params) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({ action: 'query', format: 'json', ...params }).toString();
  for (let attempt = 1; ; attempt += 1) {
    const text = await (await fetch(url, { headers: { 'User-Agent': UA } })).text();
    try {
      const data = JSON.parse(text);
      if (!data.error) return data;
    } catch {
      // Not JSON: the rate limit.
    }
    if (attempt >= 5) throw new Error(`Commons did not answer: ${text.slice(0, 120)}`);
    await sleep(3000 * attempt);
  }
}

const plainText = (html) => String(html ?? '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

async function commonsInfo(title) {
  const data = await commonsJson({ prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: String(EDGE), titles: title });
  const info = Object.values(data.query.pages)[0]?.imageinfo?.[0];
  if (!info) throw new Error(`No Commons image for ${title}`);
  return info;
}

async function commonsFile(image) {
  const path = join(dir, `${image.id}.src`);
  const needsMeta = writeMeta && !(image.author && image.licence && image.url);
  if (existsSync(path) && !needsMeta) return path;
  const info = await commonsInfo(image.title);
  if (needsMeta) {
    image.author = plainText(info.extmetadata?.Artist?.value) || 'unknown';
    image.licence = plainText(info.extmetadata?.LicenseShortName?.value) || 'unknown';
    image.url = info.descriptionurl;
  }
  if (!existsSync(path)) {
    for (let attempt = 1; ; attempt += 1) {
      const res = await fetch(info.thumburl ?? info.url, { headers: { 'User-Agent': UA } });
      if (res.ok) {
        writeFileSync(path, Buffer.from(await res.arrayBuffer()));
        break;
      }
      if (attempt >= 4) throw new Error(`download ${res.status} for ${image.title}`);
      await sleep(3000 * attempt);
    }
  }
  await sleep(700);
  return path;
}

async function sourceFor(image) {
  if (image.from) {
    const parent = byId.get(image.from);
    if (!parent) throw new Error(`${image.id}: no photo "${image.from}" to make it from`);
    return sourceFor(parent);
  }
  return commonsFile(image);
}

const xml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Words on a white label, like a note stuck on the photo: big enough to read at phone size. */
function textOverlay(text, width, height) {
  const size = Math.round(width / 24);
  const perLine = Math.floor((width * 0.86) / (size * 0.56));
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && (line + ' ' + word).length > perLine) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  const boxHeight = Math.round(lines.length * size * 1.35 + size * 0.9);
  const top = Math.round(height * 0.06);
  const left = Math.round(width * 0.05);
  const rows = lines
    .map((row, i) => `<text x="${left + size * 0.5}" y="${top + size * 1.25 + i * size * 1.35}" font-size="${size}" font-family="Arial, Helvetica, sans-serif" font-weight="bold" fill="#111">${xml(row)}</text>`)
    .join('');
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect x="${left}" y="${top}" width="${Math.round(width * 0.9)}" height="${boxHeight}" rx="${Math.round(size * 0.3)}" fill="#fffef2" stroke="#111" stroke-width="3"/>${rows}</svg>`,
  );
}

for (const image of list.images) {
  try {
    const source = await sourceFor(image);
    // Resized first, so a blur or a label is the same size on every photo.
    const sized = await sharp(source)
      .rotate()
      .resize({ width: EDGE, height: EDGE, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .toBuffer({ resolveWithObject: true });
    let prepared = sharp(sized.data);
    // A shaky hand: nothing in the frame has an edge left.
    if (image.how === 'blur') prepared = prepared.blur(Math.max(sized.info.width, sized.info.height) / 26);
    // A kitchen with the light off: about a twentieth of the brightness.
    if (image.how === 'dark') prepared = prepared.linear(0.045, 0);
    if (image.how === 'text') prepared = prepared.composite([{ input: textOverlay(image.text, sized.info.width, sized.info.height) }]);
    await prepared.jpeg({ quality: QUALITY }).toFile(join(out, `${image.id}.jpg`));
    console.log(`✓ ${image.id}`);
  } catch (error) {
    console.error(`✗ ${image.id}: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}

if (writeMeta) writeFileSync(listPath, `${JSON.stringify(list, null, 2)}\n`);
