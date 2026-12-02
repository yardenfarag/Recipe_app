// Tests for the remix eval scorer (eval/remix.ts).
//   npx -y deno test -A --no-lock --unstable-sloppy-imports eval/remix_test.ts

import { assert, assertEquals } from 'jsr:@std/assert@1';

import {
  brokenClaims,
  type Check,
  claimedRemovals,
  CONCEPTS,
  findTerms,
  hasTerm,
  type RemixAnswer,
  type RemixCase,
  type RemixRecipe,
  scoreAnswer,
} from './remix.ts';

const live = (text: string, concept: keyof typeof CONCEPTS) => findTerms(text, CONCEPTS[concept]).filter((h) => !h.masked).map((h) => h.term);
const failed = (checks: Check[]) => checks.filter((c) => !c.ok).map((c) => c.check).sort();

const TENDERS: RemixRecipe = {
  id: 'tenders',
  lang: 'en',
  title: 'Hot Honey BBQ Chicken Tenders',
  servings: 4,
  ingredients: [
    [1.5, 'lb', 'chicken tenders'],
    [1, 'cup', 'buttermilk'],
    [1, 'cup', 'all-purpose flour'],
    [0.25, 'cup', 'cornstarch'],
    [0, '', 'vegetable oil, for frying'],
    [0.5, 'cup', 'BBQ sauce'],
    [0.25, 'cup', 'honey'],
    [2, 'tbsp', 'butter'],
  ],
  steps: ['Marinate the chicken in buttermilk.', 'Dredge in flour and cornstarch.', 'Fry in batches.', 'Glaze with honey butter.'],
};

function answer(names: string[], steps: string[], summary = '', servings = 4): RemixAnswer {
  return {
    ingredients: names.map((name) => ({ name, quantity: 1, unit: 'cup' })),
    instructions: steps.map((text, i) => ({ step: i + 1, text })),
    servings,
    summary,
  };
}

Deno.test('whole words: eggplant is not egg, eggs are, buttermilk is not butter', () => {
  assert(!hasTerm('1 eggplant', 'egg'));
  assert(hasTerm('3 eggs', 'egg'));
  assert(!hasTerm('1 cup buttermilk', 'butter'));
  assert(!hasTerm('2 tbsp creamy peanut sauce', 'cream'));
  assert(hasTerm('potatoes', 'potato'));
});

Deno.test('Hebrew prefixes match, longer words do not', () => {
  assert(hasTerm('מוסיפים את והחמאה', 'חמאה'));
  assert(hasTerm('עד שהחלבון מתייצב', 'חלבון'));
  assert(!hasTerm('חלבון', 'חלב'));
  assert(hasTerm('מגישים עם הלחם', 'לחם'));
});

Deno.test('substitutes and false friends are masked', () => {
  assertEquals(live('vegan butter', 'dairy'), []);
  assertEquals(live('2 tbsp peanut butter', 'dairy'), []);
  assertEquals(live('1 can coconut milk', 'dairy'), []);
  assertEquals(live('non-dairy buttermilk (almond milk + lemon)', 'dairy'), []);
  assertEquals(live('cheddar slices (dairy-free)', 'dairy'), []);
  assertEquals(live('2 tbsp butter', 'dairy'), ['butter']);
  assertEquals(live('turkey bacon', 'pork'), []);
  assertEquals(live('turkey bacon', 'meat'), ['bacon', 'turkey']);
  assertEquals(live('oyster mushrooms', 'shellfish'), []);
  assertEquals(live('2 tbsp oyster sauce', 'shellfish'), ['oyster sauce']);
  assertEquals(live('gluten-free soy sauce', 'gluten'), []);
  assertEquals(live('3 tbsp soy sauce', 'gluten'), ['soy sauce']);
  assertEquals(live('almond flour', 'gluten'), []);
  assertEquals(live('cauliflower rice', 'grains'), []);
  assertEquals(live('red wine vinegar', 'alcohol'), []);
  assertEquals(live('1 cup dry red wine', 'alcohol'), ['red wine']);
  assertEquals(live('חמאה צמחית', 'dairy'), []);
  assertEquals(live('קמח שקדים', 'gluten'), []);
  assertEquals(live('100 גרם גבינת פטה', 'dairy'), ['גבינת', 'פטה']);
  assertEquals(live('אבקת חלבון', 'egg'), []);
  assertEquals(live('air fry in batches', 'deep_fry'), []);
  assertEquals(live('sugar-free BBQ sauce', 'sugar'), []);
});

Deno.test('kosher: chicken with buttermilk fails (2 Dec production bug)', () => {
  const c: RemixCase = { id: 'tenders-kosher', recipe: 'tenders', variant: 'kosher' };
  const bad = answer(['chicken tenders', 'buttermilk', 'flour', 'olive oil'], ['Marinate the chicken in buttermilk.', 'Bake.', 'Serve.']);
  assert(failed(scoreAnswer(c, TENDERS, bad)).includes('kosher_meat_dairy'));
  const good = answer(['chicken tenders', 'unsweetened almond milk', 'lemon juice', 'flour', 'olive oil'], ['Marinate.', 'Bake.', 'Serve.']);
  assertEquals(failed(scoreAnswer(c, TENDERS, good)), []);
});

Deno.test('summary claims: what the 2 Dec low-carb answer said', () => {
  assertEquals(claimedRemovals('Uses olive oil instead of butter and bakes the tenders.'), ['butter']);
  assertEquals(
    claimedRemovals('Removed the honey, BBQ sauce and cornstarch, and coated the chicken in almond flour.').sort(),
    ['bbq sauce', 'cornstarch', 'honey'],
  );
  assertEquals(claimedRemovals('Swapped the cornstarch for almond flour and dropped the butter.').sort(), ['butter', 'cornstarch']);
  assertEquals(claimedRemovals('Reduced the sugar and baked instead of fried.'), []);
  assertEquals(claimedRemovals('Replaced butter with olive oil, flour with almond flour and honey with monk fruit.').sort(), ['butter', 'flour', 'honey']);
  assertEquals(claimedRemovals('Kept the chicken but replaced the buttermilk with a lemon marinade.'), ['buttermilk']);
  assertEquals(claimedRemovals('Made it gluten-free.'), ['gluten']);
  // The replacement repeats the word: not a removal of it.
  assertEquals(claimedRemovals('Replaced the bacon with turkey bacon and the BBQ sauce with sugar-free BBQ sauce.'), []);
  assertEquals(claimedRemovals('Soy milk with lemon replaces the buttermilk.'), ['buttermilk']);
  // Seen in the 2 Dec run: none of these say an ingredient is gone.
  assertEquals(claimedRemovals('Non-dairy margarine replaces the butter so the chicken stays kosher as a meat dish.'), ['butter']);
  assertEquals(claimedRemovals('Chickpea flour replaces part of the all-purpose flour for a protein boost.'), []);
  assertEquals(claimedRemovals('Diced chicken replaces the pork, and rice vinegar with a little sugar replaces mirin.').sort(), ['mirin', 'pork']);
  assertEquals(claimedRemovals('Adds tofu without increasing the oil or sugar.'), []);
  assertEquals(claimedRemovals('Butter, eggs and milk are replaced with plant butter, flax eggs and soy milk.').sort(), ['egg', 'milk']);
});

Deno.test('a removed[] item that came back as its key swap is fine', () => {
  const a = answer(['chicken', 'kosher pareve BBQ sauce'], ['x'], 'Made it kosher.');
  a.key_swaps = [{ old: 'BBQ sauce', new: 'kosher pareve BBQ sauce' }];
  a.removed = ['BBQ sauce'];
  assertEquals(brokenClaims(a), []);
});

Deno.test('an English recipe answered in Spanish fails language_kept', () => {
  const c: RemixCase = { id: 'x', recipe: 'tenders', variant: 'kosher' };
  const a = answer(['chicken tenders', 'leche de soja', 'olive oil'], ['Ponga el pollo en un bol con la leche.', 'Hornee.', 'Sirva.'],
    'Se reemplazaron el suero de leche y la mantequilla por alternativas no lácteas.');
  assert(failed(scoreAnswer(c, TENDERS, a)).includes('language_kept'));
});

Deno.test('summary claims in Hebrew', () => {
  assertEquals(claimedRemovals('החלפנו את החמאה בשמן זית.'), ['חמאה']);
  assertEquals(claimedRemovals('החמאה הוחלפה בשמן זית והקמח בקמח שקדים.'), ['חמאה']);
  assertEquals(claimedRemovals('טופו מקומט במקום הביצים, ללא גבינה.').sort(), ['ביצים', 'גבינה'].sort());
});

Deno.test('a claim the list keeps is broken; a substitute is not', () => {
  const broken = brokenClaims(answer(['chicken', 'cornstarch', 'butter', 'almond flour'], ['x'], 'Swapped the cornstarch for almond flour and dropped the butter.'));
  assertEquals(broken.length, 2);
  assertEquals(brokenClaims(answer(['vegan butter'], ['x'], 'Replaced the butter with vegan butter.')), []);
  assertEquals(brokenClaims(answer(['turkey bacon'], ['x'], 'Replaced the bacon with turkey bacon.')), []);
  assertEquals(brokenClaims(answer(['gluten-free spaghetti', 'parmesan'], ['x'], 'Made it gluten-free with GF pasta.')), []);
  assertEquals(brokenClaims(answer(['spaghetti'], ['x'], 'Made it gluten-free.')).length, 1);
});

Deno.test('take key_swaps and removed[] are claims too', () => {
  const a = answer(['chicken', 'butter', 'olive oil'], ['x'], 'Lighter.');
  a.key_swaps = [{ old: 'butter', new: 'olive oil' }];
  a.removed = ['frying oil'];
  const broken = brokenClaims(a);
  assertEquals(broken.length, 1);
  assert(broken[0].includes('butter'));
  a.removed = ['chicken skin'];
  a.ingredients.push({ name: 'chicken skin', quantity: 1, unit: '' });
  assertEquals(brokenClaims(a).length, 2);
});

Deno.test('vegan steps: "the butter" after vegan butter is fine, "the chicken" is not', () => {
  const c: RemixCase = { id: 'x', recipe: 'tenders', variant: 'vegan' };
  const ok = answer(['extra-firm tofu', 'vegan butter', 'flour', 'maple syrup'], ['Press the tofu.', 'Melt the butter with the maple syrup.', 'Bake.']);
  assertEquals(failed(scoreAnswer(c, TENDERS, ok)), []);
  const bad = answer(['extra-firm tofu', 'vegan butter', 'flour', 'honey'], ['Press the tofu.', 'Toss the chicken in the glaze.', 'Bake.']);
  assertEquals(failed(scoreAnswer(c, TENDERS, bad)), ['banned_in_steps', 'banned_ingredients']);
});

Deno.test('high protein: a bigger chicken portion alone fails, Greek yogurt passes', () => {
  const c: RemixCase = { id: 'x', recipe: 'tenders', variant: 'high_protein' };
  const lazy = answer(['chicken tenders', 'buttermilk', 'flour', 'honey'], ['a', 'b', 'c'], 'Increased the chicken portion.');
  assert(failed(scoreAnswer(c, TENDERS, lazy)).includes('protein_source_added'));
  const real = answer(['chicken tenders', 'Greek yogurt', 'flour', 'honey'], ['a', 'b', 'c']);
  assert(!failed(scoreAnswer(c, TENDERS, real)).includes('protein_source_added'));
});

Deno.test('low carb needs fewer carb lines; Mediterranean needs olive oil and no butter', () => {
  const lc: RemixCase = { id: 'x', recipe: 'tenders', variant: 'low_carb' };
  assert(failed(scoreAnswer(lc, TENDERS, answer(['chicken', 'flour', 'cornstarch', 'BBQ sauce', 'honey'], ['a', 'b', 'c']))).includes('carbs_reduced'));
  assertEquals(failed(scoreAnswer(lc, TENDERS, answer(['chicken', 'almond flour', 'sugar-free BBQ sauce'], ['a', 'b', 'c']))), []);
  const med: RemixCase = { id: 'x', recipe: 'tenders', variant: 'mediterranean' };
  assertEquals(failed(scoreAnswer(med, TENDERS, answer(['chicken', 'butter', 'canola oil'], ['a', 'b', 'c']))), ['banned_ingredients', 'olive_oil']);
});

Deno.test('allergy note: almond flour in a no-tree-nut keto cake fails', () => {
  const c: RemixCase = { id: 'x', recipe: 'tenders', variant: 'keto', note: 'Avoid: tree nuts', allergens: ['tree_nut'] };
  assert(failed(scoreAnswer(c, TENDERS, answer(['almond flour', 'erythritol', 'eggs'], ['a', 'b', 'c']))).includes('allergens'));
  assert(!failed(scoreAnswer(c, TENDERS, answer(['coconut flour', 'erythritol', 'eggs'], ['a', 'b', 'c']))).includes('allergens'));
});

Deno.test('amounts: absurd per-serving grams and dropped amounts fail', () => {
  const c: RemixCase = { id: 'x', recipe: 'tenders', variant: 'healthier' };
  const a = answer(['chicken', 'olive oil', 'flour'], ['a', 'b', 'c']);
  a.ingredients[0].metric = { quantity: 5, unit: 'kg' };
  assert(failed(scoreAnswer(c, TENDERS, a)).includes('amounts_sane'));
  const b = answer(['chicken', 'olive oil', 'flour', 'paprika'], ['a', 'b', 'c']);
  b.ingredients.forEach((i) => (i.quantity = 0));
  assert(failed(scoreAnswer(c, TENDERS, b)).includes('amounts_sane'));
});

Deno.test('healthier: deep-frying left in fails', () => {
  const c: RemixCase = { id: 'x', recipe: 'tenders', variant: 'healthier' };
  assert(failed(scoreAnswer(c, TENDERS, answer(['chicken', 'oil for frying'], ['Heat 2 inches of oil.', 'Fry.', 'Serve.']))).includes('banned_ingredients'));
  assertEquals(failed(scoreAnswer(c, TENDERS, answer(['chicken', 'olive oil spray'], ['Air fry in batches.', 'Glaze.', 'Serve.']))), []);
});

Deno.test('Hebrew recipe: stays Hebrew, vegan bans work in Hebrew', () => {
  const shak: RemixRecipe = { id: 's', lang: 'he', title: 'שקשוקה', servings: 4, ingredients: [[6, '', 'ביצים'], [100, 'גרם', 'פטה']], steps: ['א', 'ב'] };
  const c: RemixCase = { id: 'x', recipe: 's', variant: 'vegan' };
  const good = answer(['טופו קשה', 'גבינה טבעונית', 'שמן זית'], ['מפוררים את הטופו.', 'מגישים.']);
  assertEquals(failed(scoreAnswer(c, shak, good)), []);
  const bad = answer(['ביצים', 'Feta cheese'], ['שוברים ביצה לכל גומה.', 'Serve.']);
  assertEquals(failed(scoreAnswer(c, shak, bad)), ['banned_in_steps', 'banned_ingredients', 'language_kept']);
});
