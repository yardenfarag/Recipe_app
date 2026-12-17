import type { PetKey } from './petFoods';

/** A remix for a pet (PIN-241). Not a diet: it is never in the kitchen profile, the Hub's labels or the diet lists. */
export type PetVariantKey = 'dog_friendly' | 'cat_friendly';

export type RecipeVariantKey =
  | 'healthier'
  | 'vegan'
  | 'vegetarian'
  | 'gluten_free'
  | 'dairy_free'
  | 'low_carb'
  | 'high_protein'
  | 'keto'
  | 'mediterranean'
  | 'paleo'
  | 'pescatarian'
  | 'halal'
  | 'kosher'
  | PetVariantKey
  | 'custom';

/** The diets and directions. Onboarding and Settings offer these as the cook's diets, so the pet remixes have their own list. */
export const RECIPE_VARIANTS: {
  key: Exclude<RecipeVariantKey, PetVariantKey>;
  label: string;
  icon: string;
  description: string;
}[] = [
  {
    key: 'healthier',
    label: 'Healthier',
    icon: 'leaf-outline',
    description: 'Less fat, sugar, and salt — same dish, lighter.',
  },
  {
    key: 'vegan',
    label: 'Vegan',
    icon: 'nutrition-outline',
    description: 'No animal products at all.',
  },
  {
    key: 'vegetarian',
    label: 'Vegetarian',
    icon: 'heart-outline',
    description: 'No meat or fish.',
  },
  {
    key: 'gluten_free',
    label: 'Gluten-free',
    icon: 'shield-checkmark-outline',
    description: 'Swap wheat and gluten sources.',
  },
  {
    key: 'dairy_free',
    label: 'Dairy-free',
    icon: 'water-outline',
    description: 'No milk, butter, or cheese.',
  },
  {
    key: 'low_carb',
    label: 'Lower carb',
    icon: 'trending-down-outline',
    description: 'Fewer starchy carbs and added sugars.',
  },
  {
    key: 'high_protein',
    label: 'High protein',
    icon: 'barbell-outline',
    description: 'Boost protein while keeping it satisfying.',
  },
  {
    key: 'keto',
    label: 'Keto',
    icon: 'flame-outline',
    description: 'Very low carb, high fat — no sugar, grains, or starch.',
  },
  {
    key: 'mediterranean',
    label: 'Mediterranean',
    icon: 'sunny-outline',
    description: 'Olive oil, vegetables, legumes, and fish; little red meat.',
  },
  {
    key: 'paleo',
    label: 'Paleo',
    icon: 'egg-outline',
    description: 'No grains, legumes, dairy, or refined sugar.',
  },
  {
    key: 'pescatarian',
    label: 'Pescatarian',
    icon: 'fish-outline',
    description: 'No meat or poultry — fish and seafood are fine.',
  },
  {
    key: 'halal',
    label: 'Halal',
    icon: 'restaurant-outline',
    description: 'No pork, alcohol, or blood.',
  },
  {
    key: 'kosher',
    label: 'Kosher',
    icon: 'checkmark-done-outline',
    description: 'No pork or shellfish, and no meat with dairy.',
  },
];

/** The pet remixes, offered in the remix sheet under their own heading. */
export const PET_VARIANTS: { key: PetVariantKey; pet: PetKey; label: string }[] = [
  { key: 'dog_friendly', pet: 'dog', label: 'Dog-friendly' },
  { key: 'cat_friendly', pet: 'cat', label: 'Cat-friendly' },
];

/** The pet a remix is for, or null for every other remix. */
export function petOfVariant(key: string | null | undefined): PetKey | null {
  return PET_VARIANTS.find((variant) => variant.key === key)?.pet ?? null;
}

export function getRecipeVariantLabel(key: RecipeVariantKey): string {
  return [...RECIPE_VARIANTS, ...PET_VARIANTS].find((v) => v.key === key)?.label ?? key;
}
