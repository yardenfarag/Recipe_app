/**
 * The sample recipe in the questions ("Creamy chicken pasta"), fitted to what the cook just answered, so they see
 * what Pinch does. Fixed rules, no AI: it is the same for everyone with the same answers, works offline and costs
 * nothing. `sampleRecipe` changes the ingredients, `fitSampleRecipe` the amounts too.
 *
 * Names are translation keys under `sampleRecipe.foods`.
 */
import { allergenFor, dislikeSuggestionFor, type AllergenKey, type DislikeSuggestionKey } from './avoidList';
import type { MeasurementSystem } from './convertMeasurement';
import type { CulinaryUnitLanguage } from './culinaryUnits';
import { displayIngredientAmount } from './displayIngredientAmount';
import { scaleIngredients } from './ingredientAmounts';
import type { KitchenDietKey, KitchenProfile } from './kitchenProfile';
import { madeYours, type MadeYoursItem, type SwapReason } from './madeYours';
import { startingServings } from './startingServings';
import type { UnitSystem } from './unitSystem';
import type { Ingredient } from '../types/recipe';

export const SAMPLE_FOODS = [
  'penne', 'chicken', 'cream', 'parmesan', 'garlic', 'onion', 'cilantro', 'mushrooms', 'olives', 'eggplant', 'tomato', 'chili',
  'glutenFreePenne', 'zucchini', 'lentilPenne', 'tofu', 'chickpeas', 'whiteBeans', 'salmon', 'cauliflower',
  'coconutMilk', 'oatCream', 'cashewCream', 'yogurt', 'oliveOil', 'nutritionalYeast',
] as const;
export type SampleFood = (typeof SAMPLE_FOODS)[number];

export type SampleRow = { food: SampleFood; to?: SampleFood | null; because?: SwapReason };

type Contains = AllergenKey | DislikeSuggestionKey | 'meat' | 'starch' | 'legume';
const CONTAINS: Partial<Record<SampleFood, Contains[]>> = {
  penne: ['gluten', 'starch'],
  glutenFreePenne: ['starch'],
  lentilPenne: ['legume'],
  chicken: ['meat'],
  tofu: ['soy', 'legume'],
  chickpeas: ['legume', 'starch'],
  whiteBeans: ['legume', 'starch'],
  salmon: ['fish', 'meat'],
  cream: ['milk'],
  yogurt: ['milk'],
  coconutMilk: ['coconut'],
  oatCream: ['gluten'],
  cashewCream: ['tree_nuts'],
  parmesan: ['milk'],
  garlic: ['garlic'],
  mushrooms: ['mushrooms'],
};

/** What each diet takes out of this recipe. Salmon is fine for a pescatarian: handled by `fits`. */
const DIET_OUT: Partial<Record<KitchenDietKey, Contains[]>> = {
  vegan: ['meat', 'milk', 'fish', 'eggs'],
  vegetarian: ['meat', 'fish'],
  pescatarian: ['meat'],
  dairy_free: ['milk'],
  gluten_free: ['gluten'],
  low_carb: ['starch'],
  keto: ['starch'],
  paleo: ['starch', 'milk', 'legume', 'gluten'],
  // Chicken stays, so the dairy goes.
  kosher: ['milk'],
};

/** Best first. The first that fits the cook wins; none fits means it is left out. */
const INSTEAD: Partial<Record<SampleFood, SampleFood[]>> = {
  penne: ['glutenFreePenne', 'zucchini'],
  chicken: ['tofu', 'chickpeas', 'mushrooms', 'cauliflower'],
  cream: ['coconutMilk', 'oatCream', 'cashewCream', 'oliveOil'],
  parmesan: ['nutritionalYeast'],
};

/** Diets that are a wish more than a rule change one thing, if nothing else did. */
const NUDGE: Partial<Record<KitchenDietKey, [SampleFood, SampleFood]>> = {
  healthier: ['cream', 'yogurt'],
  high_protein: ['penne', 'lentilPenne'],
  mediterranean: ['cream', 'oliveOil'],
};

type Answers = Pick<KitchenProfile, 'diets' | 'allergies' | 'otherAllergies' | 'dislikes'>;

/** Dislikes that can be the recipe's sixth ingredient, so nearly every answer shows something. */
const EXTRA: readonly DislikeSuggestionKey[] = ['cilantro', 'mushrooms', 'olives', 'onion', 'eggplant', 'tomato', 'chili'];

export function sampleRecipe(answers: Answers): SampleRow[] {
  const dislikes = answers.dislikes.map((item) => ({ item, key: dislikeSuggestionFor(item) }));
  const allergens = [
    ...answers.allergies.map((key) => ({ item: key as string, key })),
    ...answers.otherAllergies.flatMap((item) => {
      const key = allergenFor(item);
      return key ? [{ item, key }] : [];
    }),
  ];

  function reason(food: SampleFood): SwapReason | null {
    const has = [...(CONTAINS[food] ?? []), food] as string[];
    const allergy = allergens.find(({ key }) => has.includes(key));
    if (allergy) return { kind: 'allergy', hit: { item: allergy.item, allergen: allergy.key } };
    const diet = answers.diets.find((key) => {
      if (key === 'pescatarian' && food === 'salmon') return false;
      return DIET_OUT[key]?.some((out) => has.includes(out));
    });
    if (diet) return { kind: 'diet', diet };
    const dislike = dislikes.find(({ key }) => key !== null && has.includes(key));
    return dislike ? { kind: 'dislike', hit: { item: dislike.item } } : null;
  }

  const extra = dislikes.map(({ key }) => key).find((key) => key !== null && EXTRA.includes(key));
  const foods: SampleFood[] = ['penne', 'chicken', 'cream', 'parmesan', 'garlic', (extra as SampleFood | undefined) ?? 'onion'];

  const rows = foods.map((food): SampleRow => {
    const because = reason(food);
    if (!because) return { food };
    const options = food === 'chicken' && answers.diets.includes('pescatarian') ? (['salmon', ...INSTEAD.chicken!] as SampleFood[]) : INSTEAD[food];
    const to = options?.find((option) => !foods.includes(option) && reason(option) === null) ?? null;
    return { food, to, because };
  });

  if (!rows.some((row) => row.because)) {
    for (const diet of answers.diets) {
      const nudge = NUDGE[diet];
      if (!nudge || reason(nudge[1])) continue;
      return rows.map((row) => (row.food === nudge[0] ? { food: row.food, to: nudge[1], because: { kind: 'diet', diet } } : row));
    }
  }
  return rows;
}

// ── Amounts ──────────────────────────────────────────────────────────────────

export const SAMPLE_SERVINGS = 4;

/** For four people, as a Snap stores them: grams, and cups and spoons. No unit: a plain count. */
const AMOUNTS: Record<SampleFood, { metric: [number, string]; spoons: [number, string] }> = {
  penne: { metric: [400, 'g'], spoons: [4, 'cup'] },
  glutenFreePenne: { metric: [400, 'g'], spoons: [4, 'cup'] },
  lentilPenne: { metric: [400, 'g'], spoons: [4, 'cup'] },
  zucchini: { metric: [500, 'g'], spoons: [4, 'cup'] },
  // A weight in both, so Metric or US shows.
  chicken: { metric: [450, 'g'], spoons: [1, 'lb'] },
  tofu: { metric: [450, 'g'], spoons: [1, 'lb'] },
  salmon: { metric: [450, 'g'], spoons: [1, 'lb'] },
  chickpeas: { metric: [320, 'g'], spoons: [2, 'cup'] },
  whiteBeans: { metric: [360, 'g'], spoons: [2, 'cup'] },
  cauliflower: { metric: [400, 'g'], spoons: [4, 'cup'] },
  cream: { metric: [240, 'ml'], spoons: [1, 'cup'] },
  coconutMilk: { metric: [240, 'ml'], spoons: [1, 'cup'] },
  oatCream: { metric: [240, 'ml'], spoons: [1, 'cup'] },
  cashewCream: { metric: [240, 'ml'], spoons: [1, 'cup'] },
  yogurt: { metric: [240, 'g'], spoons: [1, 'cup'] },
  oliveOil: { metric: [60, 'ml'], spoons: [4, 'tbsp'] },
  parmesan: { metric: [50, 'g'], spoons: [0.5, 'cup'] },
  nutritionalYeast: { metric: [20, 'g'], spoons: [4, 'tbsp'] },
  garlic: { metric: [4, 'clove'], spoons: [4, 'clove'] },
  onion: { metric: [1, ''], spoons: [1, ''] },
  cilantro: { metric: [10, 'g'], spoons: [0.5, 'cup'] },
  mushrooms: { metric: [200, 'g'], spoons: [2, 'cup'] },
  olives: { metric: [70, 'g'], spoons: [0.5, 'cup'] },
  eggplant: { metric: [300, 'g'], spoons: [1, ''] },
  tomato: { metric: [250, 'g'], spoons: [2, ''] },
  chili: { metric: [2, 'g'], spoons: [1, 'tsp'] },
};

function ingredientFor(food: SampleFood, name: string): Ingredient {
  const [quantity, unit] = AMOUNTS[food].metric;
  const [spoonsQuantity, spoonsUnit] = AMOUNTS[food].spoons;
  return { name, quantity, unit, metric: { quantity, unit }, spoons: { quantity: spoonsQuantity, unit: spoonsUnit } };
}

/** How this cook reads recipes, and a food's name in their language. */
export type SampleReader = {
  system: MeasurementSystem;
  units: UnitSystem;
  language: CulinaryUnitLanguage;
  name: (food: SampleFood) => string;
};

/** `posted`: the amount in the recipe as it was posted. `amount`: this cook's, null when the food is left out. */
export type SampleLine = SampleRow & { posted: string; amount: string | null };

export type FittedSample = {
  lines: SampleLine[];
  /** How the recipe was posted, and what was made theirs, as the items of the "Made yours" line. */
  posted: MadeYoursItem[];
  mine: MadeYoursItem[];
};

/**
 * The sample with its amounts, scaled and converted by the same code as a real recipe.
 *
 * The sample is a recipe someone posted in the measures this cook doesn't use: in cups for someone who weighs, in
 * grams for someone who uses spoons. So there is a real change to show for everyone, also a cook who said "it varies"
 * and kept every default. Nothing is claimed that didn't happen: with no usual servings, or the recipe's own four,
 * the line doesn't mention servings.
 */
export function fitSampleRecipe(
  profile: KitchenProfile,
  { system, units, language, name }: SampleReader,
): FittedSample {
  const rows = sampleRecipe(profile);
  const postedSystem: MeasurementSystem = system === 'metric' ? 'original' : 'metric';
  const servings = startingServings({ servings: SAMPLE_SERVINGS }, profile.defaultServings);

  const lines = rows.map((row): SampleLine => {
    const shown = row.because ? row.to : row.food;
    const amountOf = (food: SampleFood) => {
      const [scaled] = scaleIngredients([ingredientFor(food, name(food))], SAMPLE_SERVINGS, servings);
      return displayIngredientAmount(scaled, { system, units, language });
    };
    return {
      ...row,
      posted: displayIngredientAmount(ingredientFor(row.food, name(row.food)), { system: postedSystem, units: 'us', language }),
      amount: shown ? amountOf(shown) : null,
    };
  });

  const swaps = rows.flatMap(({ food, to, because }) => (because ? [{ from: name(food), to: to ? name(to) : null, because }] : []));
  const mine = madeYours({
    ingredients: rows.flatMap((row) => {
      const shown = row.because ? row.to : row.food;
      return shown ? [ingredientFor(shown, name(shown))] : [];
    }),
    ownServings: SAMPLE_SERVINGS,
    servings,
    adapted: swaps.length > 0,
    swaps,
    // The sample doesn't show "less garlic", so it doesn't say it either.
    profile: { ...profile, tweaks: undefined },
    system,
    homeNames: [],
  });

  return {
    lines,
    posted: [
      { kind: 'servings', count: SAMPLE_SERVINGS },
      { kind: 'units', system: postedSystem },
    ],
    // On a recipe the units are said only next to something else. Here they are what changed.
    mine: mine.length > 0 ? mine : [{ kind: 'units', system }],
  };
}
