// Renders a group-chat Reel: node render.mjs episodes/fridge-01.txt
// Output goes to assets/social/instagram/reels/:
//   <episode>.mp4        1080 x 1920, 30 fps, H.264 + a "pop" for each message (needs ffmpeg on PATH, or FFMPEG=path)
//   <episode>-preview.webm  silent preview, when only Playwright's own ffmpeg is available
//   <episode>-*.png      a few stills to check by eye
// --sound=chime|drop|tap picks the message sound (sound.mjs); --sound-only swaps the sound of an existing MP4 without re-rendering.
// --stills writes only the check stills, to look at a new episode before the full render.
// Uses Playwright from web/node_modules and the installed Google Chrome.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { writeWav, DEFAULT_STYLE } from './sound.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '../../../../../web/package.json'));
const { chromium } = require('playwright');

const flags = process.argv.slice(2).filter(a => a.startsWith('--'));
const epFile = process.argv.slice(2).find(a => !a.startsWith('--'));
if (!epFile) { console.error('Usage: node render.mjs episodes/<name>.txt [--sound=chime|drop|tap] [--sound-only] [--stills]'); process.exit(1); }
const style = (flags.find(f => f.startsWith('--sound=')) || '').slice(8) || DEFAULT_STYLE;
const soundOnly = flags.includes('--sound-only');  // keep the existing MP4's picture, replace only its sound
const name = path.basename(epFile, '.txt');
const outDir = path.resolve(here, '../../reels');
mkdirSync(outDir, { recursive: true });
const FPS = 30;

// ---------- which ffmpeg ----------
function findFfmpeg() {
  const full = process.env.FFMPEG || 'ffmpeg';
  if (spawnSync(full, ['-version']).status === 0) return { bin: full, full: true };
  const pw = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.cache'), 'ms-playwright');
  if (existsSync(pw)) {
    const dir = readdirSync(pw).filter(d => d.startsWith('ffmpeg-')).sort().pop();
    const exe = dir && readdirSync(path.join(pw, dir)).find(f => f.startsWith('ffmpeg'));
    if (exe) return { bin: path.join(pw, dir, exe), full: false };
  }
  return null;
}

// ---------- render ----------
const ff = findFfmpeg();
const browser = await chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files'] });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
page.on('pageerror', e => { console.error('Page error:', e.message); process.exit(1); });
await page.addInitScript(text => { window.EPISODE = text; }, readFileSync(path.resolve(here, epFile), 'utf8'));
await page.goto(pathToFileURL(path.join(here, 'chat.html')).href);
const { duration, events } = await page.evaluate(() => window.ready);
console.log(`${name}: ${duration}s, ${events.length} messages`);

// stills: early, the busiest moment, the end
const lightOn = events.find(e => e.kind === 'light');
for (const [label, t] of [['a', 3], ['b', lightOn ? lightOn.t + 2.2 : duration / 2], ['c', duration - 0.3]]) {
  await page.evaluate(t => window.setTime(t), t);
  await page.screenshot({ path: path.join(outDir, `${name}-${label}.png`) });
}

if (flags.includes('--stills')) { await browser.close(); process.exit(0); }
if (!ff) { console.log('No ffmpeg found: stills only.'); await browser.close(); process.exit(0); }
const wav = path.join(outDir, `${name}.wav`);
writeWav(wav, duration, events, style);
const run = args => spawnSync(ff.bin, ['-y', '-nostdin', '-loglevel', 'error', ...args], { stdio: 'inherit' }).status === 0;
const mp4 = path.join(outDir, `${name}.mp4`);
if (soundOnly) {
  await browser.close();
  if (!ff.full || !existsSync(mp4)) { console.error(`--sound-only needs ffmpeg and an existing ${name}.mp4`); process.exit(1); }
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), `reel-${name}-`)), a = path.join(tmpDir, 'audio.m4a'), o = path.join(tmpDir, 'out.mp4');
  const ok = run(['-i', wav, '-c:a', 'aac', '-b:a', '128k', a])
    && run(['-i', mp4, '-i', a, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-shortest', '-movflags', '+faststart', o]);
  if (ok) writeFileSync(mp4, readFileSync(o));
  rmSync(tmpDir, { recursive: true, force: true });
  if (!ok) { console.error('ffmpeg failed'); process.exit(1); }
  console.log(`Replaced the sound in ${mp4} (${style})`); process.exit(0);
}
const out = path.join(outDir, ff.full ? `${name}.mp4` : `${name}-preview.webm`);
// Frames go to a temp folder first: streaming them slowly into ffmpeg 9's pipe input hangs on Windows.
const tmp = mkdtempSync(path.join(os.tmpdir(), `reel-${name}-`));
const frames = Math.round(duration * FPS);
for (let i = 0; i < frames; i++) {
  await page.evaluate(t => window.setTime(t), i / FPS);
  await page.screenshot({ type: 'jpeg', quality: 92, path: path.join(tmp, `${String(i).padStart(5, '0')}.jpg`) });
  if (i % 150 === 0) process.stdout.write(`  frame ${i}/${frames}\n`);
}
await browser.close();
const frameIn = ['-framerate', String(FPS), '-i', path.join(tmp, '%05d.jpg')];
// Video and sound are encoded separately and then joined: ffmpeg 9.1 on Windows hangs encoding both in one run.
const v = path.join(tmp, 'video.mp4'), a = path.join(tmp, 'audio.m4a');
const ok = ff.full
  ? run([...frameIn, '-vf', 'scale=out_range=tv,format=yuv420p', '-color_range', 'tv', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', v])
    && run(['-i', wav, '-c:a', 'aac', '-b:a', '128k', a])
    && run(['-i', v, '-i', a, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-shortest', '-movflags', '+faststart', out])
  : run([...frameIn, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '24', '-deadline', 'realtime', '-cpu-used', '8', '-pix_fmt', 'yuv420p', out]);  // Playwright's ffmpeg only has VP9
rmSync(tmp, { recursive: true, force: true });
if (!ok) { console.error('ffmpeg failed'); process.exit(1); }
console.log(`Wrote ${out}${ff.full ? '' : ' (silent preview: install ffmpeg for the MP4 with sound)'}`);
