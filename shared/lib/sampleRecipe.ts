/**
 * The sample recipe in the questions ("Creamy chicken pasta"), fitted to what the cook just answered, so they see
 * what Pinch does before they choose whether it should. Fixed rules, no AI: it is the same for everyone with the same
 * answers, works offline and costs nothing.
 *
 * Names are translation keys under `sampleRecipe.foods`.
 */
import { allergenFor, dislikeSuggestionFor, type AllergenKey, type DislikeSuggestionKey } from './avoidList';
import type { KitchenDietKey, KitchenProfile } from './kitchenProfile';
import type { SwapReason } from './madeYours';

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
