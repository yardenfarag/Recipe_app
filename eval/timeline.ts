// PIN-228 timeline eval: can a model read from a recipe's steps what a cooking timeline needs? How much is work and
// how much is waiting, the oven, whether it is eaten hot, and, above all, whether it can be made the day before.
//   npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts timeline [--runs=3] [--models=a@none,b@low]
//   npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts timeline --spot=300
// 30 public Hub recipes against hand labels in cases/timeline.json, scored in code. The recipes are downloaded once
// into eval/private/timeline.json (not in git). Nothing in the apps uses this yet: it answers a question.

import { chatJson, percentile, pool, PRIVATE, readJson, readJsonOr, RESULTS, ROOT, writeJson } from './lib.ts';
import { score, type TimelineAnswer, type TimelineCase } from './timelineScore.ts';

type Recipe = {
  public_slug: string;
  title: string;
  servings: number | null;
  estimated_time_minutes: number | null;
  ingredients: { name: string }[];
  instructions: { text: string }[];
};

export const SYSTEM = `You read a recipe and answer what a host needs to plan the cooking for a dinner with guests.
The recipe can be in any language. Go by the steps. Where they leave a time open, give the usual time for that step.

- work_minutes: minutes somebody is busy: chopping, mixing, frying, stirring, watching a pan, assembling.
- wait_minutes: minutes the food needs and nobody does anything: in the oven, simmering under a lid, chilling, freezing, cooling, resting, rising, marinating. Use the shortest time the recipe allows. Work that fits inside the wait still counts as work.
- oven_minutes: the part of the wait that is in the oven. 0 without an oven.
- oven_celsius: the oven temperature the recipe states, in Celsius (convert Fahrenheit). The first one when there are several. Null when it states none.
- serve: "hot" when it is meant to be eaten hot or fresh from the pan, "cold" when it is served chilled or cold, "any" when room temperature is normal (most cakes and cookies).
- day_before_reason: one short sentence: what happens to this dish when it is finished today and served tomorrow?
- day_before: true only when the WHOLE dish, finished, is still safe and about as good the next day, after the fridge or the counter and reheating if it is eaten hot. A guest should not be able to tell. When you are not sure, answer false.
- part_day_before: the parts worth making the day before, in a few words of English, such as "the marinade" or "the sauce". Empty when there are none.

Not the day before (day_before is false), whatever the recipe says elsewhere:
- anything fried, crisp or battered, and anything that must be eaten right away
- raw or lightly cooked fish and seafood, sushi, and reheated fish and shellfish
- dressed leaf salads, and cut avocado, apple or banana that is left open to the air
- pasta in sauce, risotto, and scrambled or soft eggs
- steak, chicken breast and skewers, which dry out when reheated
Usually fine the day before: stews and braises, soups, dal and curries, meatballs in sauce, baked savoury pies, chilled desserts that have to set, and most cakes and cookies.`;

const SCHEMA = {
  type: 'object',
  properties: {
    work_minutes: { type: 'integer' },
    wait_minutes: { type: 'integer' },
    oven_minutes: { type: 'integer' },
    oven_celsius: { type: ['integer', 'null'] },
    serve: { type: 'string', enum: ['hot', 'cold', 'any'] },
    day_before_reason: { type: 'string' },
    day_before: { type: 'boolean' },
    part_day_before: { type: 'string' },
  },
  required: [
    'work_minutes',
    'wait_minutes',
    'oven_minutes',
    'oven_celsius',
    'serve',
    'day_before_reason',
    'day_before',
    'part_day_before',
  ],
};

const MODELS = [
  'openai/gpt-6-luna@none',
  'openai/gpt-6-luna@low',
  'openai/gpt-6.1-terra@low',
  'openai/gpt-6.2-sol@low',
  'anthropic/claude-haiku-5.5@none',
  'anthropic/claude-sonnet-5.6@low',
];

async function hub(query: string): Promise<Recipe[]> {
  const url = Deno.env.get('EXPO_PUBLIC_SUPABASE_URL');
  const key = Deno.env.get('EXPO_PUBLIC_SUPABASE_KEY');
  if (!url || !key) throw new Error('EXPO_PUBLIC_SUPABASE_URL and _KEY are needed in .env');
  const select = 'public_slug,title,servings,estimated_time_minutes,ingredients,instructions';
  const res = await fetch(`${url}/rest/v1/recipe_cards?select=${select}&${query}`, {
    headers: { apikey: key, authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error(`Hub answered ${res.status}`);
  return await res.json();
}

function ask(recipe: Recipe, model: string) {
  const [id, reasoning] = model.split('@');
  return chatJson<TimelineAnswer>({
    model: id,
    system: SYSTEM,
    content: [
      `Title: ${recipe.title}`,
      `Total time on the card: ${recipe.estimated_time_minutes ?? 'unknown'} minutes`,
      `Ingredients: ${recipe.ingredients.map((item) => item.name).join(', ')}`,
      `Steps:\n${recipe.instructions.map((step, i) => `${i + 1}. ${step.text}`).join('\n')}`,
    ].join('\n'),
    schema: SCHEMA,
    name: 'timeline',
    reasoning: reasoning as 'none' | 'low' | 'medium' | 'high',
    maxTokens: 3000,
  });
}

const pct = (value: number) => `${Math.round(value * 100)}%`;

export async function timelineCommand(args: string[]): Promise<void> {
  const flags = Object.fromEntries(args.map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? 'true']));
  const models = flags.models ? flags.models.split(',') : MODELS;
  if (flags.spot) return await spot(Number(flags.spot), models);

  const { cases } = await readJson<{ cases: TimelineCase[] }>(`${ROOT}cases/timeline.json`);
  const path = `${PRIVATE}timeline.json`;
  let recipes = await readJsonOr<Recipe[]>(path, []);
  if (!cases.every((c) => recipes.some((r) => r.public_slug === c.slug))) {
    recipes = await hub(`public_slug=in.(${cases.map((c) => c.slug).join(',')})`);
    await writeJson(path, recipes);
  }
  const bySlug = new Map(recipes.map((recipe) => [recipe.public_slug, recipe]));
  const runs = Math.max(1, Number(flags.runs ?? 1));
  const lines: string[] = [];
  const details: string[] = [];
  await Promise.all(models.map(async (model) => {
    const jobs = cases.filter((c) => bySlug.has(c.slug)).flatMap((c) => Array.from({ length: runs }, () => c));
    let cost = 0;
    const times: number[] = [];
    const answers = await pool(jobs, 10, async (testCase) => {
      const reply = await ask(bySlug.get(testCase.slug)!, model).catch((err) => {
        console.log(`${model} ${testCase.title}: ${String(err).slice(0, 160)}`);
        return null;
      });
      cost += reply?.costUsd ?? 0;
      if (reply) times.push(reply.ms);
      return { testCase, answer: reply?.data ?? null };
    });
    const s = score(answers);
    lines.push(
      `| ${model} | ${s.wrongAhead.length} of ${s.notAhead} | ${pct(s.foundAhead)} | ${pct(s.steady)} | ${pct(s.serve)} | ${
        pct(s.oven)
      } | ${pct(s.celsius)} | ${pct(s.work)} | ${pct(s.wait)} | ${s.failed} | $${(cost / jobs.length * 1000).toFixed(2)} | ${
        (percentile(times, 50)! / 1000).toFixed(1)
      } s |`,
    );
    details.push(`### ${model}\n\n${[...new Set(s.notes)].map((note) => `- ${note}`).join('\n')}\n`);
  }));
  const text = [
    '| Model | Wrongly "can be made the day before" | Found, of those that can | Same answer every run | Serve hot or cold | Uses the oven | Oven temperature | Work time in range | Waiting time in range | Failed calls | $ per 1,000 recipes | Time (p50) |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...lines.sort(),
    '',
    ...details.sort(),
  ].join('\n');
  console.log(text);
  if (flags.out) await Deno.writeTextFile(`${RESULTS}${flags.out}`, `${text}\n`);
}

/** Asks about many Hub recipes and lists only the ones it would make the day before, to be read through by a person. */
async function spot(count: number, [model]: string[]): Promise<void> {
  const recipes = await hub(`courses=neq.{}&order=public_slug.asc&limit=${count}`);
  let cost = 0;
  const yes = (await pool(recipes, 25, async (recipe) => {
    const reply = await ask(recipe, model).catch(() => null);
    cost += reply?.costUsd ?? 0;
    return reply?.data.day_before ? `${recipe.title} — ${reply.data.day_before_reason}` : null;
  })).filter(Boolean);
  console.log(`${yes.length} of ${recipes.length}, $${cost.toFixed(2)}\n${yes.join('\n')}`);
}
