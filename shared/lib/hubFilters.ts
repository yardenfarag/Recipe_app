import { HIGH_PROTEIN_GRAMS } from './recipeNutrition';
import type { HubSort } from './supabase/cookingHub';

/** The Hub's on-or-off filters (PIN-226). The database does the filtering (hub_cards_for_cook). */
export type HubQuickFilter = 'under30' | 'veggie' | 'highProtein';

export const HUB_QUICK_FILTERS: HubQuickFilter[] = ['under30', 'veggie', 'highProtein'];

/** What the filters ask the database for. */
export function hubQuickQuery(quick: HubQuickFilter[]): { maxMinutes?: number; fitsDiets?: string[]; minProtein?: number } {
  return {
    ...(quick.includes('under30') ? { maxMinutes: 30 } : {}),
    ...(quick.includes('veggie') ? { fitsDiets: ['vegetarian', 'vegan'] } : {}),
    ...(quick.includes('highProtein') ? { minProtein: HIGH_PROTEIN_GRAMS } : {}),
  };
}

export function parseHubQuickFilters(value: string | null | undefined): HubQuickFilter[] {
  const wanted = new Set((value ?? '').split(',').map((part) => part.trim()));
  return HUB_QUICK_FILTERS.filter((filter) => wanted.has(filter));
}

/** The chips over the Hub: one tap sets the sort and the filters together. */
export type HubChip = 'popular' | 'newest' | 'under30' | 'veggie';

export const HUB_CHIPS: HubChip[] = ['popular', 'newest', 'under30', 'veggie'];

export type HubChipState = { sort: HubSort; quick: HubQuickFilter[] };

const CHIP_STATE: Record<HubChip, HubChipState> = {
  popular: { sort: 'popular', quick: [] },
  newest: { sort: 'newest', quick: [] },
  under30: { sort: 'popular', quick: ['under30'] },
  veggie: { sort: 'popular', quick: ['veggie'] },
};

export function hubChipState(chip: HubChip): HubChipState {
  return CHIP_STATE[chip];
}

/** The chip that describes the list, or null for a mix only the Filter panel can make. */
export function hubChipOf({ sort, quick }: HubChipState): HubChip | null {
  return (
    HUB_CHIPS.find((chip) => {
      const state = CHIP_STATE[chip];
      return state.sort === sort && state.quick.length === quick.length && state.quick.every((filter) => quick.includes(filter));
    }) ?? null
  );
}

/** "1,200+ to try": the number to show, rounded down, and whether there are more than that. */
export function roundedHubCount(count: number): { number: number; more: boolean } {
  const step = count >= 1000 ? 100 : count >= 100 ? 10 : 1;
  const number = Math.floor(count / step) * step;
  return { number, more: number < count };
}
