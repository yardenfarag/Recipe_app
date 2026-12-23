// Fridge photos in Snap: does the food check spot the inside of a fridge, freezer or cupboard, and does asking change
// its answer on dishes and recipes? Runs the production check (contentGate.ts: classifyForGate) with and
// without `spotKitchen` on the photos of the content gate, photo and pantry evals.
//   npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/kitchenPhoto.ts [--runs=1] [extra fridge photo...]
// Scored in code against the labels in cases/images.json and cases/pantry.json. Prints only.

import {
  classifyForGate,
  type ContentKind,
  type KitchenPlace,
} from '../supabase/functions/_shared/extraction/contentGate.ts';
import { exists, fileBase64, mimeForPath, pool, PRIVATE, readJson, ROOT } from './lib.ts';

type Expected = 'kitchen' | 'food' | 'not_food' | 'either';
type Case = { id: string; path: string; expected: Expected; place?: string };

/** Photos with no single right answer: a closet of cleaning products, a drawer of spices, a cellar of jars. */
const EITHER = ['web-closet-cleaning', 'web-spice-drawer', 'commons-cellar-jars', 'web-pantry-pots-dim'];

const extra = Deno.args.filter((a) => !a.startsWith('--'));
const runs = Number(Deno.args.find((a) => a.startsWith('--runs='))?.slice(7) ?? 1);

const images = await readJson<{ id: string; use: string; food?: boolean }[]>(`${ROOT}cases/images.json`);
const { cases: pantry } = await readJson<{ cases: { id: string; place: string }[] }>(`${ROOT}cases/pantry.json`);
const all: Case[] = [
  ...images.map((i) => ({
    id: i.id,
    path: `${PRIVATE}images/${i.id}.jpg`,
    expected: (i.food === false ? 'not_food' : 'food') as Expected,
  })),
  ...pantry.map((p) => ({
    id: p.id,
    path: `${PRIVATE}pantry/prepared/${p.id}@small.jpg`,
    expected: (EITHER.includes(p.id) || p.place === 'other' ? 'either' : 'kitchen') as Expected,
    place: p.place,
  })),
  ...extra.map((path) => ({ id: path.split(/[\\/]/).pop()!, path, expected: 'kitchen' as Expected, place: 'fridge' })),
];
const cases: Case[] = [];
for (const c of all) {
  if (await exists(c.path)) cases.push(c);
  else console.log(`skipped, not on disk: ${c.id}`);
}

type Row = { c: Case; before: ContentKind; after: ContentKind; place?: KitchenPlace };
const jobs = Array.from({ length: runs }, () => cases).flat();
const rows = (await pool(jobs, 8, async (c): Promise<Row | null> => {
  try {
    const input = { imageBase64: await fileBase64(c.path), mimeType: await mimeForPath(c.path) };
    const [before, after] = await Promise.all([
      classifyForGate(input),
      classifyForGate(input, { spotKitchen: true }),
    ]);
    return { c, before: before.kind, after: after.kind, place: after.kitchenPlace };
  } catch (err) {
    console.log(`error ${c.id}: ${String(err).slice(0, 160)}`);
    return null;
  }
})).filter((r): r is Row => r !== null);

function right({ c, after, place }: Row): boolean {
  if (c.expected === 'kitchen') return Boolean(place);
  if (c.expected === 'food') return after !== 'unrelated';
  if (c.expected === 'not_food') return after === 'unrelated' && !place;
  return true;
}

for (const r of rows) {
  const ok = right(r);
  if (!ok || r.c.expected === 'kitchen' || r.c.expected === 'either' || r.before !== r.after) {
    console.log(`${ok ? ' ' : 'X'} ${r.c.expected.padEnd(8)} ${r.c.id.padEnd(34)} ${r.before} -> ${r.after} ${r.place ?? ''}${ok && r.c.expected === 'kitchen' && r.place !== r.c.place ? ` (is a ${r.c.place})` : ''}`);
  }
}
for (const expected of ['kitchen', 'food', 'not_food'] as const) {
  const set = rows.filter((r) => r.c.expected === expected);
  console.log(`${expected}: ${set.filter(right).length}/${set.length} right`);
}
const spotted = rows.filter((r) => r.c.expected === 'kitchen' && r.place);
console.log(`kitchen place named right: ${spotted.filter((r) => r.place === r.c.place).length}/${spotted.length}`);
console.log(`food turned away without the question: ${rows.filter((r) => r.c.expected === 'food' && r.before === 'unrelated').length}`);
