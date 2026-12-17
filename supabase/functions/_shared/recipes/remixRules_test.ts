// npx deno test -A --no-lock supabase/functions/_shared/recipes/remixRules_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import type { RecipeVariantKey } from './recipeVariant.ts';
import { allergiesFromNote, checkRemixTake, ingredientName, type RuleRecipe, type RuleTake } from './remixRules.ts';

/** The 2 Dec 2026 recipe the old remix got wrong. */
const TENDERS: RuleRecipe = {
  ingredients: [
    { name: 'chicken tenders', quantity: 700, unit: 'g' },
    { name: 'buttermilk', quantity: 1, unit: 'cup' },
    { name: 'all-purpose flour', quantity: 1, unit: 'cup' },
    { name: 'cornstarch', quantity: 2, unit: 'tbsp' },
    { name: 'honey', quantity: 0.5, unit: 'cup' },
    { name: 'BBQ sauce', quantity: 0.5, unit: 'cup' },
    { name: 'butter', quantity: 2, unit: 'tbsp' },
    { name: 'hot sauce', quantity: 2, unit: 'tbsp' },
    { name: 'oil for frying', quantity: 0, unit: '' },
  ],
  instructions: [
    { step: 1, text: 'Soak the chicken in buttermilk for 30 minutes.' },
    { step: 2, text: 'Dredge in flour and cornstarch, then fry at 175°C for 5 minutes.' },
    { step: 3, text: 'Melt the butter with honey, BBQ sauce and hot sauce, and toss.' },
  ],
};

const STEPS = [{ step: 1, text: 'Cook it differently.' }];

/** A take with these ingredients: an original one keeps its amount, a new one is 1 cup. */
function take(names: (string | RuleTake['ingredients'][number])[], extra: Partial<RuleTake> = {}): RuleTake {
  return {
    ingredients: names.map((item) => {
      if (typeof item !== 'string') return item;
      const original = TENDERS.ingredients.find((i) => i.name === item);
      return original ? { ...original } : { name: item, quantity: 1, unit: 'cup' };
    }),
    instructions: STEPS,
    ...extra,
  };
}

function flagged(variant: RecipeVariantKey | undefined, names: string[], instruction?: string): string[] {
  return checkRemixTake({ original: TENDERS, take: take(names), variant, instruction })
    .filter((v) => v.ingredient)
    .map((v) => v.ingredient!);
}

Deno.test('kosher: buttermilk with chicken is meat with dairy (the 2 Dec bug)', () => {
  const violations = checkRemixTake({
    original: TENDERS,
    take: take(['chicken tenders', 'buttermilk', 'flour']),
    variant: 'kosher',
  });
  assertEquals(violations.map((v) => [v.rule, v.ingredient]), [['meat_with_dairy', 'buttermilk']]);
});

Deno.test('kosher: non-dairy stand-ins with chicken pass, and so does dairy without meat', () => {
  assertEquals(flagged('kosher', ['chicken tenders', 'coconut milk', 'margarine', 'oat milk', 'vegan butter']), []);
  assertEquals(flagged('kosher', ['salmon', 'butter', 'cream']), []);
  assertEquals(flagged('kosher', ['חזה עוף', 'חמאה']), ['חמאה']);
  assertEquals(flagged('kosher', ['חזה עוף', 'חמאת בוטנים', 'חלב קוקוס']), []);
  assertEquals(flagged('kosher', ['pechuga de pollo', 'mantequilla']), ['mantequilla']);
  assertEquals(flagged('kosher', ['куриное филе', 'сливочное масло']), ['сливочное масло']);
});

Deno.test('kosher: pork, shellfish and non-kosher fish are out', () => {
  assertEquals(flagged('kosher', ['bacon', 'shrimp', 'catfish', 'salmon', 'beef']), ['bacon', 'shrimp', 'catfish']);
});

Deno.test('vegan: every animal product is caught, in five languages', () => {
  assertEquals(flagged('vegan', ['chicken tenders', 'honey', 'eggs', 'gelatin', 'anchovies']), [
    'chicken tenders',
    'anchovies',
    'eggs',
    'honey',
    'gelatin',
  ]);
  assertEquals(flagged('vegan', ['דבש', 'חזה עוף']), ['חזה עוף', 'דבש']);
  assertEquals(flagged('vegan', ['мёд', 'курица']), ['курица', 'мёд']);
  assertEquals(flagged('vegan', ['pechuga de pollo', 'miel']), ['pechuga de pollo', 'miel']);
  assertEquals(flagged('vegan', ['دجاج', 'عسل']), ['دجاج', 'عسل']);
});

Deno.test('vegan: plant stand-ins are not false positives', () => {
  assertEquals(
    flagged('vegan', [
      'extra-firm tofu',
      'coconut milk',
      'almond butter',
      'peanut butter',
      'vegan butter',
      'eggplant',
      'chickpeas',
      'plant-based chicken',
      'maple syrup',
      'unsweetened soy milk',
      'agar',
      'butternut squash',
      'cream of tartar',
      'חלב שקדים',
      'חציל',
    ]),
    [],
  );
});

Deno.test('vegetarian and pescatarian', () => {
  assertEquals(flagged('vegetarian', ['eggs', 'parmesan', 'fish sauce', 'chicken stock']), [
    'chicken stock',
    'fish sauce',
  ]);
  assertEquals(flagged('pescatarian', ['salmon', 'tuna steak', 'shrimp', 'chicken stock', 'fish gelatin', 'gelatin']), [
    'chicken stock',
    'gelatin',
  ]);
});

Deno.test('keto: flour, starch, sugar and sweet sauces are out; keto swaps pass', () => {
  assertEquals(
    flagged('keto', ['all-purpose flour', 'cornstarch', 'honey', 'BBQ sauce', 'coconut sugar', 'rice', 'potatoes']),
    ['BBQ sauce', 'coconut sugar', 'honey', 'all-purpose flour', 'cornstarch', 'rice', 'potatoes'],
  );
  assertEquals(
    flagged('keto', [
      'almond flour',
      'sugar-free BBQ sauce',
      'cauliflower rice',
      'powdered erythritol',
      'butter',
      'pork rinds',
      'xanthan gum',
      'green beans',
    ]),
    [],
  );
});

Deno.test('keto: sugar-free sweeteners pass, powdered or not, and "for the dough" is not dough (2 Dec bug)', () => {
  assertEquals(
    flagged('keto', [
      'powdered allulose for the dough',
      'powdered allulose',
      'allulose (for the dough)',
      'powdered erythritol, for dusting',
      'powdered monk fruit sweetener',
      'monkfruit',
      'stevia',
      'xylitol',
      'powdered Swerve',
      'brown sugar substitute',
      'almond flour para la masa',
      'mozzarella for the dough',
      'אבקת אריתריטול לבצק',
      'אלולוז',
      'אבקת אלולוז',
      'ממתיק מונק פרוט',
      'סוכר קסיליטול',
      'אבקת סוכר סטיביה',
    ]),
    [],
  );
  // Real sugar and real dough still count, whatever they are for.
  assertEquals(
    flagged('keto', [
      'powdered sugar',
      'icing sugar for dusting',
      'sugar for the dough',
      'all-purpose flour for the dough',
      'pizza dough',
      'אבקת סוכר',
      'סוכר לבצק',
      'קמח לבצק',
    ]),
    [
      'powdered sugar',
      'icing sugar for dusting',
      'sugar for the dough',
      'אבקת סוכר',
      'סוכר לבצק',
      'all-purpose flour for the dough',
      'pizza dough',
      'קמח לבצק',
    ],
  );
  // The purpose note is only dropped for the diet check, and never the start of a name.
  assertEquals(flagged('gluten_free', ['mozzarella for the dough', 'flour for dusting']), ['flour for dusting']);
  assertEquals(flagged('keto', ['for the dough: sugar']), ['for the dough: sugar']);
});

Deno.test('paleo is strict like the Hub check: dairy, grains, legumes, soy, refined sugar, seed oils', () => {
  assertEquals(
    flagged('paleo', ['butter', 'vegetable oil', 'soy sauce', 'peanuts', 'sugar', 'flour', 'black beans']),
    ['butter', 'sugar', 'soy sauce', 'flour', 'black beans', 'peanuts', 'vegetable oil'],
  );
  assertEquals(
    flagged('paleo', [
      'olive oil',
      'avocado oil',
      'honey',
      'maple syrup',
      'coconut aminos',
      'arrowroot',
      'tapioca starch',
      'almond flour',
      'sweet potato',
      'coconut milk',
    ]),
    [],
  );
});

Deno.test('halal: pork, alcohol and gelatin of unknown source', () => {
  assertEquals(flagged('halal', ['bacon', 'white wine', 'mirin', 'gelatin']), ['bacon', 'white wine', 'mirin', 'gelatin']);
  assertEquals(
    flagged('halal', ['turkey bacon', 'white wine vinegar', 'ginger beer', 'beef gelatin', 'chicken', 'shrimp']),
    [],
  );
});

Deno.test('gluten-free and dairy-free', () => {
  assertEquals(flagged('gluten_free', ['soy sauce', 'panko', 'tamari', 'gluten-free panko', 'cornstarch']), [
    'soy sauce',
    'panko',
  ]);
  assertEquals(flagged('dairy_free', ['buttermilk', 'oat milk', 'coconut cream', 'parmesan']), [
    'buttermilk',
    'parmesan',
  ]);
});

Deno.test('directions (healthier, low-carb, Mediterranean) have no forbidden list', () => {
  assertEquals(flagged('healthier', ['butter', 'sugar', 'chicken']), []);
  assertEquals(flagged('low_carb', ['honey', 'chicken']), []);
  assertEquals(flagged('mediterranean', ['butter']), []);
});

const ALLERGY = 'Extra spicy. I am allergic to peanuts, milk and dairy, kiwi: remove anything that contains them and use a suitable alternative';

Deno.test('the allergy note is read back into an avoid list', () => {
  assertEquals(allergiesFromNote(ALLERGY), { allergies: ['peanuts', 'milk'], otherAllergies: ['kiwi'], dislikes: [] });
  assertEquals(
    allergiesFromNote('I am allergic to milk and dairy, meat and poultry: remove anything that contains them'),
    { allergies: ['milk', 'meat'], otherAllergies: [], dislikes: [] },
  );
  assertEquals(allergiesFromNote('no cilantro'), null);
  assertEquals(allergiesFromNote(undefined), null);
});

Deno.test('allergies in the note are checked on top of the variant', () => {
  assertEquals(flagged('vegan', ['peanut oil', 'kiwi slices', 'almonds', 'tofu'], ALLERGY), ['peanut oil', 'kiwi slices']);
  assertEquals(flagged(undefined, ['butter', 'coconut milk'], ALLERGY), ['butter']);
});

Deno.test('a removed ingredient still in the list is caught (the 2 Dec low-carb bug)', () => {
  const violations = checkRemixTake({
    original: TENDERS,
    take: take(['chicken tenders', 'almond flour', 'cornstarch', { name: 'unsalted butter', quantity: 2, unit: 'tbsp' }], {
      removed: ['cornstarch', 'butter', 'all-purpose flour'],
    }),
  });
  assertEquals(
    violations.map((v) => [v.rule, v.ingredient]),
    [
      ['removed_still_present', 'cornstarch'],
      ['removed_still_present', 'unsalted butter'],
    ],
  );
});

Deno.test('a removed ingredient replaced by a different product is not flagged', () => {
  const violations = checkRemixTake({
    original: TENDERS,
    take: take(['chicken tenders', 'almond butter', 'avocado oil for frying', 'arrowroot'], {
      removed: ['butter', 'oil for frying', 'cornstarch', 'parsley'],
      key_swaps: [
        { old: 'chicken tenders', new: 'more chicken tenders' },
        { old: 'frying', new: 'baking' },
      ],
    }),
  });
  assertEquals(violations, []);
});

Deno.test('a swap whose old ingredient is still there is caught', () => {
  const violations = checkRemixTake({
    original: TENDERS,
    take: take(['chicken tenders', 'honey', 'maple syrup'], { key_swaps: [{ old: 'honey', new: 'maple syrup' }] }),
  });
  assertEquals(violations.map((v) => v.rule), ['removed_still_present']);
});

Deno.test('a take identical to the original is caught', () => {
  const same = { ...TENDERS, removed: [], key_swaps: [] };
  assertEquals(checkRemixTake({ original: TENDERS, take: same }).map((v) => v.rule), ['unchanged']);
});

Deno.test('sanity: empty ingredients, lost steps and a unit with no amount', () => {
  assertEquals(checkRemixTake({ original: TENDERS, take: { ingredients: [], instructions: STEPS } }).map((v) => v.rule), [
    'no_ingredients',
  ]);
  const broken: RuleTake = {
    ingredients: [
      { name: 'tofu', quantity: 0, unit: 'g' },
      { name: 'salt', quantity: 0, unit: 'to taste' },
      { name: 'oil for frying', quantity: 0, unit: '' },
    ],
    instructions: [],
  };
  assertEquals(checkRemixTake({ original: TENDERS, take: broken }).map((v) => [v.rule, v.ingredient]), [
    ['no_steps', undefined],
    ['bad_amount', 'tofu'],
  ]);
});

Deno.test('high-protein needs a new protein source, not just more chicken (the 2 Dec bug)', () => {
  const more: RuleTake = { ...TENDERS, ingredients: [{ name: 'chicken tenders', quantity: 1000, unit: 'g' }, ...TENDERS.ingredients.slice(1)] };
  assertEquals(checkRemixTake({ original: TENDERS, take: more, variant: 'high_protein' }).map((v) => v.rule), [
    'no_new_protein',
  ]);
  const yogurt: RuleTake = {
    ...TENDERS,
    ingredients: [{ name: 'Greek yogurt', quantity: 1, unit: 'cup' }, ...TENDERS.ingredients.filter((i) => i.name !== 'buttermilk')],
  };
  assertEquals(checkRemixTake({ original: TENDERS, take: yogurt, variant: 'high_protein' }), []);
});

Deno.test('a swap or removal written with its amount still counts ("700 g chicken tenders")', () => {
  const violations = checkRemixTake({
    original: TENDERS,
    take: take(['chicken tenders', 'tofu'], {
      removed: ['700 g chicken tenders'],
      key_swaps: [{ old: '1 cup buttermilk', new: 'soy milk' }],
    }),
  });
  assertEquals(violations.map((v) => [v.rule, v.ingredient]), [['removed_still_present', 'chicken tenders']]);
});

Deno.test('an added ingredient with no amount is caught; an original one without an amount may stay', () => {
  const zero: RuleTake = {
    ingredients: [
      { name: 'tofu', quantity: 400, unit: 'g' },
      { name: 'oil for frying', quantity: 0, unit: '' },
      { name: 'avocado oil for frying', quantity: 0, unit: '' },
      { name: 'parsley, to garnish', quantity: 0, unit: '' },
      { name: 'unsweetened soy milk for slurry', quantity: 0, unit: '' },
    ],
    instructions: STEPS,
  };
  assertEquals(checkRemixTake({ original: TENDERS, take: zero }).map((v) => [v.rule, v.ingredient]), [
    ['bad_amount', 'unsweetened soy milk for slurry'],
  ]);
});

Deno.test('a "removed" ingredient that is still there with a new amount is an amount change, not a false claim', () => {
  const violations = checkRemixTake({
    original: TENDERS,
    take: take(['chicken tenders', 'Greek yogurt', { name: 'all-purpose flour', quantity: 0.75, unit: 'cup' }], {
      removed: ['all-purpose flour', 'buttermilk'],
    }),
  });
  assertEquals(violations, []);
});

Deno.test('vegan: a stand-in named "plant butter" or "non-dairy creamer" passes; for an allergy it still counts', () => {
  assertEquals(flagged('vegan', ['plant butter', 'non-dairy creamer', 'vegan mayo', 'plant-based cream cheese']), []);
  assertEquals(flagged('keto', ['vegan BBQ sauce']), ['vegan BBQ sauce']);
});

Deno.test('oil to grease or brush with needs no amount', () => {
  const greased: RuleTake = {
    ingredients: [
      { name: 'tofu', quantity: 400, unit: 'g' },
      { name: 'oil, for coating the rack', quantity: 0, unit: '' },
      { name: 'cooking spray', quantity: 0, unit: '' },
      { name: 'olive oil for brushing', quantity: 0, unit: '' },
    ],
    instructions: STEPS,
  };
  assertEquals(checkRemixTake({ original: TENDERS, take: greased }), []);
});

Deno.test('a note on what an ingredient replaces is not the ingredient ("canola oil (instead of butter)")', () => {
  assertEquals(ingredientName('שמן קנולה (במקום חמאה)'), 'שמן קנולה');
  assertEquals(ingredientName('canola oil instead of butter'), 'canola oil');
  assertEquals(ingredientName('oat milk (in place of buttermilk)'), 'oat milk');
  assertEquals(ingredientName('butter'), 'butter');
  assertEquals(flagged('kosher', ['סטריפס חזה עוף', 'שמן קנולה (במקום חמאה)']), []);
  assertEquals(flagged('kosher', ['chicken tenders', 'soy milk (replaces buttermilk)']), []);
});

Deno.test('vegan: oyster mushrooms are not shellfish, in Hebrew either', () => {
  assertEquals(flagged('vegan', ['oyster mushrooms', 'פטריות אויסטר', 'king oyster mushroom strips', 'вешенки']), []);
  assertEquals(flagged('vegan', ['oysters']), ['oysters']);
});

Deno.test('water, salt and a renamed frying oil may be added without an amount (eval, 2 Dec)', () => {
  const staples: RuleTake = {
    ingredients: [
      { name: 'tofu', quantity: 400, unit: 'g' },
      { name: 'water', quantity: 0, unit: '' },
      { name: 'מלח', quantity: 0, unit: '' },
      { name: 'canola oil', quantity: 0, unit: '' },
      { name: 'cashews', quantity: 0, unit: '' },
    ],
    instructions: STEPS,
  };
  assertEquals(checkRemixTake({ original: TENDERS, take: staples }).map((v) => [v.rule, v.ingredient]), [
    ['bad_amount', 'cashews'],
  ]);
  // Without an amount-less oil in the original, an added oil needs an amount.
  const noFryingOil: RuleRecipe = { ...TENDERS, ingredients: TENDERS.ingredients.filter((i) => i.name !== 'oil for frying') };
  assertEquals(checkRemixTake({ original: noFryingOil, take: staples }).map((v) => [v.rule, v.ingredient]), [
    ['bad_amount', 'canola oil'],
    ['bad_amount', 'cashews'],
  ]);
});

/** Masala Pasta, 2 Dec 2026: every high-protein take was dropped for "tomato" and a "fish-free" sauce. */
const MASALA: RuleRecipe = {
  ingredients: [
    { name: 'pasta', quantity: 200, unit: 'g' },
    { name: 'tomato', quantity: 2, unit: '' },
    { name: 'tomato ketchup', quantity: 2, unit: 'tbsp' },
    { name: 'onion', quantity: 1, unit: '' },
  ],
  instructions: STEPS,
};

Deno.test('removing "tomato ketchup" does not claim the plain tomato is gone (PIN-204)', () => {
  const kept: RuleTake = {
    ingredients: [
      { name: 'pasta', quantity: 200, unit: 'g' },
      { name: 'tomato', quantity: 2, unit: '' },
      { name: 'paneer', quantity: 150, unit: 'g' },
      { name: 'onion', quantity: 1, unit: '' },
    ],
    instructions: STEPS,
    removed: ['tomato ketchup'],
    key_swaps: [{ old: '2 tbsp tomato ketchup', new: 'tomato paste' }],
  };
  assertEquals(checkRemixTake({ original: MASALA, take: kept, variant: 'high_protein' }), []);
  // Claiming the plain tomato is gone while it is still there is still caught.
  const lie: RuleTake = { ...kept, removed: ['tomato'], key_swaps: [] };
  assertEquals(
    checkRemixTake({ original: MASALA, take: lie, variant: 'high_protein' }).map((v) => [v.rule, v.ingredient]),
    [['removed_still_present', 'tomato']],
  );
});

Deno.test('an "X-free" ingredient is not X: allergies and diets (PIN-204)', () => {
  const take: RuleTake = {
    ingredients: [
      { name: 'paneer', quantity: 150, unit: 'g' },
      { name: 'fish-free no-added-sugar Schezwan sauce', quantity: 1, unit: 'tbsp' },
      { name: 'anchovy paste', quantity: 1, unit: 'tsp' },
    ],
    instructions: STEPS,
  };
  const hits = checkRemixTake({ original: MASALA, take, instruction: 'I am allergic to fish: remove anything that contains them' });
  assertEquals(hits.filter((v) => v.rule === 'allergen').map((v) => v.ingredient), ['anchovy paste']);
  const vegan = checkRemixTake({ original: MASALA, take, variant: 'vegan' }).filter((v) => v.rule === 'forbidden');
  assertEquals(vegan.map((v) => v.ingredient).sort(), ['anchovy paste', 'paneer']);
});

Deno.test('vegan and dairy-free: a plant cream with a word in its name is not dairy (PIN-206)', () => {
  const plant = [
    'unsweetened cashew cooking cream',
    'unsweetened soy cooking cream',
    'coconut whipping cream',
    'oat barista milk',
    'almond Greek-style yogurt',
  ];
  assertEquals(flagged('vegan', plant), []);
  assertEquals(flagged('dairy_free', plant), []);
  // Still dairy: a dairy word after "and" or "with", or with no plant base.
  assertEquals(flagged('vegan', ['rice and cheese sauce', 'coconut with cream', 'heavy whipping cream']), [
    'rice and cheese sauce',
    'coconut with cream',
    'heavy whipping cream',
  ]);
});

Deno.test('dog-friendly and cat-friendly: foods that are bad for the pet are caught, in five languages (PIN-241)', () => {
  for (const variant of ['dog_friendly', 'cat_friendly'] as const) {
    assertEquals(flagged(variant, ['chicken tenders', 'onion powder', 'dark chocolate', 'raisins', 'red wine', 'pumpkin']), [
      'onion powder',
      'dark chocolate',
      'raisins',
      'red wine',
    ]);
    assertEquals(flagged(variant, ['בצל', 'ajo', 'изюм', 'شوكولاتة']).sort(), ['בצל', 'ajo', 'изюм', 'شوكولاتة'].sort());
    assertEquals(flagged(variant, ['carrots', 'rice', 'red wine vinegar', 'breadcrumbs']), []);
  }
});

Deno.test('pet remixes: stock has to say it has neither onion nor garlic', () => {
  assertEquals(flagged('dog_friendly', ['chicken stock']), ['chicken stock']);
  assertEquals(flagged('dog_friendly', ['chicken stock without onion or garlic', 'onion- and garlic-free stock']), []);
});

Deno.test('cat-friendly leaves dairy out, dog-friendly may keep it', () => {
  assertEquals(flagged('cat_friendly', ['butter', 'salmon']), ['butter']);
  assertEquals(flagged('dog_friendly', ['butter', 'salmon', 'tamarind paste']), ['tamarind paste']);
});
