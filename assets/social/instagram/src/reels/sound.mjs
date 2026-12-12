// Sounds for the chat Reels, synthesised so there is nothing to license.
// Each message style is a short "new message" sound of our own; the fridge light gets a low hum.
import { writeFileSync } from 'node:fs';

const RATE = 44100;
const TAU = 2 * Math.PI;

// A soft bell: a sine plus a quieter inharmonic partial, quick attack, exponential decay.
const bell = (f, len = 0.22, decay = 18) => x =>
  (Math.sin(TAU * f * x) + 0.25 * Math.sin(TAU * f * 2.76 * x) * Math.exp(-x * 30))
  * Math.min(1, x * 400) * Math.exp(-x * decay) * (x < len ? 1 : 0);

// A wooden tap: fundamental plus a fast-dying 4th harmonic.
const wood = f => x =>
  (Math.sin(TAU * f * x) + 0.5 * Math.sin(TAU * f * 4 * x) * Math.exp(-x * 90))
  * Math.min(1, x * 600) * Math.exp(-x * 28);

// A droplet: a sine whose pitch glides up fast, like a drop landing in water.
const drop = (f0, f1) => x => {
  const k = 60, phase = f1 * x + (f0 - f1) * (1 - Math.exp(-k * x)) / k;
  return Math.sin(TAU * phase) * Math.min(1, x * 500) * Math.exp(-x * 30);
};

// Each style: list of [offset seconds, length seconds, gain, voice].
export const STYLES = {
  chime: { message: [[0, 0.25, 0.32, bell(1046.5)], [0.07, 0.3, 0.3, bell(1568)]],
           everyone: [[0, 0.25, 0.26, bell(1046.5)], [0.06, 0.25, 0.26, bell(1318.5)], [0.12, 0.35, 0.28, bell(1568)]] },
  drop:  { message: [[0, 0.16, 0.45, drop(500, 1250)]],
           everyone: [[0, 0.16, 0.38, drop(450, 1100)], [0.09, 0.16, 0.38, drop(550, 1400)]] },
  tap:   { message: [[0, 0.18, 0.36, wood(1318.5)], [0.08, 0.2, 0.34, wood(987.8)]],
           everyone: [[0, 0.18, 0.3, wood(987.8)], [0.07, 0.18, 0.3, wood(1318.5)], [0.14, 0.22, 0.32, wood(1760)]] },
};
export const DEFAULT_STYLE = 'drop';

const hum = x => 0.22 * Math.sin(TAU * 110 * x) * Math.min(1, x * 20) * Math.exp(-x * 2.5)
  + 0.12 * Math.sin(TAU * 220 * x) * Math.exp(-x * 3);

// events: [{ t, kind: 'pop' | 'light' | 'everyone' }]
export function writeWav(file, duration, events, style = DEFAULT_STYLE) {
  const n = Math.ceil(duration * RATE), buf = new Float32Array(n);
  const add = (start, len, gain, fn) => {
    const s = Math.floor(start * RATE);
    for (let i = 0; i < len * RATE && s + i < n; i++) buf[s + i] += gain * fn(i / RATE);
  };
  const S = STYLES[style];
  if (!S) throw new Error(`Unknown sound style "${style}". Styles: ${Object.keys(STYLES).join(', ')}`);
  for (const e of events) {
    if (e.kind === 'light') add(e.t, 0.9, 1, hum);
    for (const [off, len, gain, voice] of e.kind === 'everyone' ? S.everyone : S.message) add(e.t + off, len, gain, voice);
  }
  const data = Buffer.alloc(44 + n * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + n * 2, 4); data.write('WAVE', 8); data.write('fmt ', 12);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, buf[i])) * 32767), 44 + i * 2);
  writeFileSync(file, data);
}
