import type { KitchenProfile } from "@shared/lib/kitchenProfile";
import { PET_KEYS, type PetKey } from "@shared/lib/petFoods";
import { petOfVariant, type RecipeVariantKey } from "@shared/lib/recipeVariants";

const keyFor = (userId: string) => `pinch:petOfferAnswered:${userId}`;
/** When storage is blocked, an answer lasts until the page closes. */
const memory = new Map<string, PetKey[]>();

/** The pets this cook was already asked about, whatever they said. */
export function answeredPetOffers(userId: string): PetKey[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(keyFor(userId)) ?? "null");
    if (Array.isArray(saved)) return PET_KEYS.filter((pet) => saved.includes(pet));
  } catch {
    // Blocked or broken: what this visit knows.
  }
  return memory.get(userId) ?? [];
}

export function rememberPetOffer(userId: string, pet: PetKey): void {
  const next = [...new Set([...answeredPetOffers(userId), pet])];
  memory.set(userId, next);
  try {
    window.localStorage.setItem(keyFor(userId), JSON.stringify(next));
  } catch {
    // Kept in memory instead.
  }
}

/**
 * The pet to offer a warning for after this remix was saved (PIN-241): someone who makes a dish dog-friendly probably has
 * a dog. Not one already in their profile, and each pet once.
 */
export function petToOffer(variant: RecipeVariantKey, profile: KitchenProfile, answered: PetKey[]): PetKey | null {
  const pet = petOfVariant(variant);
  return pet && !profile.pets?.includes(pet) && !answered.includes(pet) ? pet : null;
}
