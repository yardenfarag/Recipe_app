// Things made like a recipe but not eaten (a coffee body scrub, soap): does the food check turn them away, and does it
// still let through food that sounds like them (a spice rub, whipped coffee)? Runs the production check
// (contentGate.ts: classifyForGate), second opinion included, and the step behind it that reads the recipe
// (recipeExtraction.ts: NOT_EATEN_RULE). A post is turned away when either says so.
//   npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/notEaten.ts [--runs=3]
// Scored in code against cases/notEaten.json. Prints only.

import { classifyForGate } from '../supabase/functions/_shared/extraction/contentGate.ts';
import { extractRecipeWithLlm, llmFoundRecipe } from '../supabase/functions/_shared/extraction/recipeExtraction.ts';
import { pool, readJson, ROOT } from './lib.ts';

type Case = { id: string; food: boolean; text: string; image?: string };

const runs = Number(Deno.args.find((a) => a.startsWith('--runs='))?.slice(7) ?? 3);
const cases = await readJson<Case[]>(`${ROOT}cases/notEaten.json`);

const rows = await pool(Array.from({ length: runs }, () => cases).flat(), 8, async (c) => {
  try {
    const [{ kind, notEaten }, recipe] = await Promise.all([
      classifyForGate({ description: c.text, thumbnailUrl: c.image ?? null }),
      extractRecipeWithLlm({ platform: 'web', sourceUrl: '', description: c.text, topComments: [] }),
    ]);
    const check = kind !== 'unrelated';
    const read = llmFoundRecipe(recipe);
    return { c, said: `${check ? 'pass' : 'stop'}/${read ? 'recipe' : 'none'}${notEaten || recipe.not_for_eating ? '!' : ''}`, told: Boolean(notEaten || recipe.not_for_eating), check, read, ok: (check && read) === c.food };
  } catch (err) {
    return { c, said: `error ${String(err).slice(0, 160)}`, told: c.food, check: !c.food, read: !c.food, ok: false };
  }
});

console.log('food check/reader, one per run (! = the cook is told it is not for eating)');
for (const c of cases) {
  const own = rows.filter((r) => r.c === c);
  console.log(`${own.every((r) => r.ok) ? ' ' : 'X'} ${c.food ? 'food     ' : 'not eaten'} ${c.id.padEnd(24)} ${own.map((r) => r.said).join(', ')}`);
}
for (const food of [false, true]) {
  const set = rows.filter((r) => r.c.food === food);
  console.log(`${food ? 'food let through' : 'not eaten, turned away'}: ${set.filter((r) => r.ok).length}/${set.length} (food check ${set.filter((r) => r.check === food).length}, reader ${set.filter((r) => r.read === food).length})`);
}
const nonFood = rows.filter((r) => !r.c.food);
console.log(`told it is not for eating: ${nonFood.filter((r) => r.told).length}/${nonFood.length}; said of food: ${rows.filter((r) => r.c.food && r.told).length}`);
