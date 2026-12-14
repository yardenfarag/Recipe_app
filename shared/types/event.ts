import type { AllergenKey } from '../lib/avoidList';
import type { KitchenDietKey } from '../lib/kitchenProfile';
import type { RecipeCourse } from './recipe';

/** The courses of an event's menu, in the order they are served (PIN-223). */
export const EVENT_COURSES: readonly RecipeCourse[] = ['starter', 'main', 'side', 'dessert'];

/** An allergy or a diet. `guests`: how many of the people it is for; null = everyone. */
export type EventNeed =
  | { kind: 'allergy'; key: AllergenKey; guests: number | null }
  /** An allergy typed in, outside the fixed list. Only the ingredient names can be searched for it. */
  | { kind: 'other'; key: string; guests: number | null }
  | { kind: 'diet'; key: KitchenDietKey; guests: number | null };

/** What the host tells Pinch about the event. Guests never see any of it but the name and the date. */
export type EventDetails = {
  name: string;
  /** The host's calendar day, "2026-12-18". */
  date: string;
  /** Everyone who eats, the host included. */
  people: number;
  needs: EventNeed[];
  courses: Record<RecipeCourse, number>;
  /** Kitchen appliances they can't use there (ApplianceKey). */
  missingAppliances: string[];
};

/** One dish of the menu: from the host's Library, from the Hub, or neither once that recipe is gone. */
export type EventDish = {
  id: string;
  course: RecipeCourse;
  position: number;
  /** The dish's name in the host's language when it was picked. */
  title: string;
  recipeId: string | null;
  cardId: string | null;
  /** The host chose it, so Pinch never replaces it and says when it doesn't fit. */
  addedByHost: boolean;
  /** When its ingredients went on the shopping list. */
  listedAt: string | null;
  /** For how many times the recipe they went there. */
  listedTimes: number | null;
};

export type EventShare = { token: string; includeRecipes: boolean };

export type CookEvent = EventDetails & { id: string; dishes: EventDish[]; share: EventShare | null };
