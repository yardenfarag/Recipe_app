import { describe, expect, it } from 'vitest';

import { HUB_CHIPS, hubChipOf, hubChipState, hubQuickQuery, parseHubQuickFilters, roundedHubCount } from './hubFilters';

describe('Hub chips', () => {
  it('each chip is the one shown for what it sets', () => {
    for (const chip of HUB_CHIPS) expect(hubChipOf(hubChipState(chip))).toBe(chip);
  });

  it('a mix made in the Filter panel is no chip', () => {
    expect(hubChipOf({ sort: 'newest', quick: ['under30'] })).toBeNull();
    expect(hubChipOf({ sort: 'popular', quick: ['under30', 'veggie'] })).toBeNull();
  });
});

describe('Hub quick filters', () => {
  it('say what to ask the database for', () => {
    expect(hubQuickQuery([])).toEqual({});
    expect(hubQuickQuery(['veggie', 'under30'])).toEqual({ maxMinutes: 30, fitsDiets: ['vegetarian', 'vegan'] });
    expect(hubQuickQuery(['highProtein'])).toEqual({ minProtein: 30 });
  });

  it('come back from an address', () => {
    expect(parseHubQuickFilters('veggie,nope')).toEqual(['veggie']);
    expect(parseHubQuickFilters(null)).toEqual([]);
  });
});

describe('roundedHubCount', () => {
  it('rounds down, so it never promises more than there are', () => {
    expect(roundedHubCount(1264)).toEqual({ number: 1200, more: true });
    expect(roundedHubCount(137)).toEqual({ number: 130, more: true });
    expect(roundedHubCount(42)).toEqual({ number: 42, more: false });
    expect(roundedHubCount(1300)).toEqual({ number: 1300, more: false });
  });
});
