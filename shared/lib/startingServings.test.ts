import { describe, expect, it } from 'vitest';

import { startingServings } from './startingServings';

describe('startingServings', () => {
  it("opens at the cook's usual count", () => {
    expect(startingServings({ servings: 4 }, 2)).toBe(2);
    expect(startingServings({ servings: 2, courses: ['main'], tags: ['pasta'] }, 6)).toBe(6);
  });

  it("keeps the recipe's own count when nothing is set", () => {
    expect(startingServings({ servings: 4 }, undefined)).toBe(4);
    expect(startingServings({ servings: 0 }, undefined)).toBe(1);
  });

  it('never splits a batch', () => {
    expect(startingServings({ servings: 24 }, 2)).toBe(24);
    expect(startingServings({ servings: 8, courses: ['dessert'] }, 2)).toBe(8);
    expect(startingServings({ servings: 8, tags: ['Baking'] }, 2)).toBe(8);
    expect(startingServings({ servings: 8, tags: ['snack'], treat_for: ['dog'] }, 2)).toBe(8);
  });
});
