/**
 * How close are Pinch's guesses at missing amounts (`amount_guesses`, ADR 047)?
 *
 * Takes public Hub recipes whose source gave every amount, blanks them all (in the list and in the steps), lets a model
 * guess, and compares grams and millilitres with the source's. All blank is the hardest case: an import usually has
 * some amounts to go by. A few cents a run, under a minute.
 *
 *   npx deno run -A --no-lock --env-file=.env --config supabase/functions/deno.json eval/amounts.ts openai/gpt-6-luna
 */

import { guessAmounts } from '../supabase/functions/_shared/recipes/enrich/guessAmounts.ts';

type Amount = { quantity: number; unit: string };
type Row = { name: string; part?: string; quantity: number; unit: string; metric?: Amount };
type Card = { title: string; servings: number; ingredients: Row[]; instructions: { step: number; text: string }[] };

const CASES = 24;
const AT_ONCE = 12;
const model = Deno.args[0] ?? 'openai/gpt-6-luna';
const url = Deno.env.get('EXPO_PUBLIC_SUPABASE_URL')!;
const key = Deno.env.get('EXPO_PUBLIC_SUPABASE_KEY')!;

const NUMBER = '(?:\\d+\\s+\\d/\\d|\\d+(?:[.,/]\\d+)?(?:\\s*[½¼¾⅓⅔⅛])?|[½¼¾⅓⅔⅛])';
const UNITS =
  'cups?|tablespoons?|tbsp|teaspoons?|tsp|g|grams?|kg|ml|l|liters?|ounces?|oz|pounds?|lbs?|cloves?|cans?|pinch|sticks?|packages?|bags?|heads?';
/** Takes the amounts out of a step but leaves times, temperatures and pan sizes. */
const withoutAmounts = (text: string) =>
  text.replace(new RegExp(`${NUMBER}(?:\\s*(?:-|–|to|or)\\s*${NUMBER})?\\s*(?:${UNITS})\\b\\.?\\s*(?:of\\s+)?`, 'gi'), '');

const response = await fetch(
  `${url}/rest/v1/recipe_cards?select=title,servings,ingredients,instructions&platform=eq.web&source_language=eq.en` +
    '&servings=gte.2&servings=lte.12&treat_for=is.null&order=id&limit=300',
  { headers: { apikey: key } },
);
if (!response.ok) throw new Error(`recipe_cards: ${response.status} ${await response.text()}`);
const cards = ((await response.json()) as Card[])
  .filter(({ ingredients }) =>
    ingredients.length >= 6 && ingredients.length <= 16 && ingredients.every((row) => row.quantity > 0 && row.metric?.quantity)
  )
  .slice(0, CASES);

const PER_UNIT: Record<string, number> = { g: 1, ml: 1, kg: 1000, liter: 1000 };
/** Grams or millilitres; null for things you count. */
const size = (amount: Amount) => (PER_UNIT[amount.unit] ? amount.quantity * PER_UNIT[amount.unit] : null);
const off = (ratio: number) => Math.max(ratio, 1 / ratio);
const within = (ratios: number[], times: number) =>
  `${Math.round((100 * ratios.filter((ratio) => off(ratio) <= times).length) / ratios.length)}% within ${times}x`;

const main: number[] = [];
const small: number[] = [];
const far: string[] = [];
const times: number[] = [];
let [asked, answered, cost, failed] = [0, 0, 0, 0];

async function test(card: Card) {
  const blank = {
    ...card,
    ingredients: card.ingredients.map(({ name, part }) => ({ ...(part ? { part } : {}), name, quantity: 0, unit: '' })),
    instructions: card.instructions.map((step) => ({ ...step, text: withoutAmounts(step.text) })),
  };
  const started = Date.now();
  const { guesses, usage } = await guessAmounts(blank, { model, timeoutMs: 45_000 });
  times.push(Date.now() - started);
  cost += usage?.costUsd ?? 0;
  asked += card.ingredients.length;
  answered += guesses.size;
  for (const [row, guess] of guesses) {
    const truth = size(card.ingredients[row].metric!);
    const guessed = size(guess.metric);
    if (!truth || !guessed) continue;
    (truth >= 25 ? main : small).push(guessed / truth);
    if (truth >= 25 && off(guessed / truth) > 2.5) {
      far.push(`${card.title.slice(0, 40)} (${card.servings}): ${card.ingredients[row].name.slice(0, 40)} ${truth} -> ${guessed}`);
    }
  }
}

const queue = [...cards];
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let card = queue.shift(); card; card = queue.shift()) {
      await test(card).catch((error) => {
        failed++;
        console.error(String(error).slice(0, 300));
      });
    }
  }),
);

times.sort((a, b) => a - b);
console.log(`${model}: ${cards.length} recipes, ${failed} failed, ${answered}/${asked} rows guessed, $${cost.toFixed(4)}`);
console.log(`  median ${times[times.length >> 1]} ms, slowest ${times.at(-1)} ms`);
console.log(`  25 g/ml or more (${main.length}): ${[1.5, 2, 3].map((limit) => within(main, limit)).join(', ')}`);
console.log(`  smaller (${small.length}): ${[1.5, 2, 3].map((limit) => within(small, limit)).join(', ')}`);
for (const line of far) console.log(`    ${line}`);
