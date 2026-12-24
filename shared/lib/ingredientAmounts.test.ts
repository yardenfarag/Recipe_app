import { describe, expect, it } from 'vitest';
import type { Ingredient } from '../types/recipe';

import {
  displayIngredientAmount,
  displayedAmountIsPinch,
  ingredientAmountIsUnknown,
  recipeHasGuessedAmounts,
} from './displayIngredientAmount';
import {
  pickIngredientAmount,
  readIngredientAmount,
  scaleIngredient,
  scaleIngredients,
  withSourceAmounts,
} from './ingredientAmounts';

const flour = {
  name: 'flour',
  quantity: 1,
  unit: 'cup',
  metric: { quantity: 120, unit: 'g' },
  spoons: { quantity: 1, unit: 'cup' },
};

const milk = {
  name: 'milk',
  quantity: 240,
  unit: 'ml',
  metric: { quantity: 240, unit: 'ml' },
  spoons: { quantity: 1, unit: 'cup' },
};

describe('a hand-edited row while its amounts recalculate (ADR 018)', () => {
  // The server drops metric/spoons from changed rows until the new ones are written.
  const edited: Ingredient = { name: 'carrot', quantity: 300, unit: 'g' };

  it('shows the written amount in either system', () => {
    expect(displayIngredientAmount(edited, { system: 'metric' })).toBe('300 g');
    expect(displayIngredientAmount(edited, { system: 'original' })).not.toBe('');
    expect(ingredientAmountIsUnknown(edited, 'metric')).toBe(false);
    expect(ingredientAmountIsUnknown(edited, 'original')).toBe(false);
  });
});

describe('pickIngredientAmount', () => {
  it('uses extracted grams for solids instead of converting cups to ml', () => {
    expect(pickIngredientAmount(flour, 'metric')).toEqual({ quantity: 120, unit: 'g' });
    expect(pickIngredientAmount(flour, 'original')).toEqual({ quantity: 1, unit: 'cup' });
  });

  it('uses extracted ml for liquids and cups in spoons mode', () => {
    expect(pickIngredientAmount(milk, 'metric')).toEqual({ quantity: 240, unit: 'ml' });
    expect(pickIngredientAmount(milk, 'original')).toEqual({ quantity: 1, unit: 'cup' });
  });

  it('falls back to unit conversion when dual amounts are missing', () => {
    expect(pickIngredientAmount({ quantity: 1, unit: 'cup' }, 'metric')).toEqual({
      quantity: 240,
      unit: 'ml',
    });
  });

  it('shows grams in Spoons mode to a Metric reader (PIN-53)', () => {
    const chocolate = { quantity: 100, unit: 'g', metric: { quantity: 100, unit: 'g' }, spoons: { quantity: 3.5, unit: 'oz' } };
    expect(pickIngredientAmount(chocolate, 'original')).toEqual({ quantity: 3.5, unit: 'oz' });
    expect(pickIngredientAmount(chocolate, 'original', 'metric')).toEqual({ quantity: 100, unit: 'g' });
    expect(pickIngredientAmount({ quantity: 150, unit: 'g' }, 'original', 'metric')).toEqual({ quantity: 150, unit: 'g' });
    expect(pickIngredientAmount({ quantity: 150, unit: 'g' }, 'original', 'us')).toEqual({ quantity: 5.25, unit: 'oz' });
    expect(pickIngredientAmount(flour, 'original', 'metric')).toEqual({ quantity: 1, unit: 'cup' });
  });
});

describe('scaleIngredients', () => {
  it('scales source, metric, and spoons together', () => {
    const [scaled] = scaleIngredients([flour], 2, 4);
    expect(scaled.quantity).toBe(2);
    expect(scaled.metric).toEqual({ quantity: 240, unit: 'g' });
    expect(scaled.spoons).toEqual({ quantity: 2, unit: 'cup' });
  });
});

describe('scaleIngredient', () => {
  it('scales a swap back to base servings', () => {
    const scaled = scaleIngredient(flour, 0.5);
    expect(scaled.quantity).toBe(0.5);
    expect(scaled.metric).toEqual({ quantity: 60, unit: 'g' });
  });
});

describe('readIngredientAmount', () => {
  it('accepts a valid amount and rejects malformed ones', () => {
    expect(readIngredientAmount({ quantity: 120, unit: 'g' })).toEqual({
      quantity: 120,
      unit: 'g',
    });
    expect(readIngredientAmount({ quantity: 1 })).toBeUndefined();
    expect(readIngredientAmount(null)).toBeUndefined();
  });
});

describe('displayIngredientAmount', () => {
  it('renders extracted grams in grams mode', () => {
    expect(displayIngredientAmount(flour, { system: 'metric' })).toBe('120 g');
    expect(displayIngredientAmount(flour, { system: 'original' })).toBe('1 cup');
  });

  it('localizes extracted dual units', () => {
    expect(displayIngredientAmount(flour, { system: 'metric', language: 'he' })).toBe('120 גרם');
    expect(displayIngredientAmount(flour, { system: 'original', language: 'he' })).toBe('1 כוס');
  });

  it('leaves unknown amounts blank instead of 0', () => {
    const soy = { name: 'soy sauce', quantity: 0, unit: '' };
    expect(ingredientAmountIsUnknown(soy)).toBe(true);
    expect(displayIngredientAmount(soy)).toBe('');
  });

  it('keeps to-taste as a unit instead of calling it unknown', () => {
    const salt = { name: 'salt', quantity: 0, unit: 'to taste' };
    expect(ingredientAmountIsUnknown(salt)).toBe(false);
    expect(displayIngredientAmount(salt)).toBe('to taste');
  });

  it('treats a scaled-down teaspoon as a pinch', () => {
    const salt = { name: 'salt', quantity: 0.05, unit: 'tsp' };
    expect(displayIngredientAmount(salt)).toBe('a pinch');
    expect(displayedAmountIsPinch(salt)).toBe(true);
    expect(displayedAmountIsPinch(flour)).toBe(false);
  });
});

describe('withSourceAmounts', () => {
  it('backfills grams from the source onto translations saved without them', () => {
    const translated: Ingredient[] = [{ name: 'קמח', quantity: 1, unit: 'כוס' }];
    const [ingredient] = withSourceAmounts(translated, [flour]);
    expect(pickIngredientAmount(ingredient, 'metric')).toEqual({ quantity: 120, unit: 'g' });
    expect(ingredient.name).toBe('קמח');
  });

  it('keeps amounts the translation already has', () => {
    const translated = [{ ...flour, name: 'קמח', metric: { quantity: 125, unit: 'g' } }];
    expect(withSourceAmounts(translated, [flour])[0].metric).toEqual({ quantity: 125, unit: 'g' });
  });

  it('leaves stale translations alone when ingredients no longer line up', () => {
    const translated: Ingredient[] = [{ name: 'קמח', quantity: 2, unit: 'כוס' }];
    expect(withSourceAmounts(translated, [flour])[0].metric).toBeUndefined();
    expect(withSourceAmounts(translated, [flour, milk])).toBe(translated);
  });
});

describe('withSourceAmounts and headings', () => {
  it("shows the recipe's heading when the translation has none, and the translation's when it has", () => {
    const source = [{ ...flour, part: 'For the dough' }];
    const translated: Ingredient = { name: 'קמח', quantity: 1, unit: 'כוס' };
    expect(withSourceAmounts([translated], source)[0].part).toBe('For the dough');
    expect(withSourceAmounts([{ ...translated, part: 'לבצק' }], source)[0].part).toBe('לבצק');
    expect(withSourceAmounts([translated], [flour])[0]).not.toHaveProperty('part');
  });
});

describe('an amount Pinch guessed (ADR 047)', () => {
  const guess = { metric: { quantity: 180, unit: 'ml' }, spoons: { quantity: 0.75, unit: 'cup' } };
  const guessed: Ingredient = { name: 'milk', quantity: 0, unit: '', guess };

  it('shows with ≈ in either system, and is no longer unknown', () => {
    expect(displayIngredientAmount(guessed, { system: 'metric' })).toBe('≈ 180 ml');
    expect(displayIngredientAmount(guessed, { system: 'original' })).toMatch(/^≈ .*cup/);
    expect(ingredientAmountIsUnknown(guessed, 'metric')).toBe(false);
    expect(recipeHasGuessedAmounts([milk, guessed])).toBe(true);
  });

  it('never stands in for an amount from the source', () => {
    const stated = { ...milk, guess };
    expect(displayIngredientAmount(stated, { system: 'metric' })).toBe('240 ml');
    expect(displayIngredientAmount({ ...guessed, unit: 'to taste' }, { system: 'metric' })).not.toContain('≈');
    expect(recipeHasGuessedAmounts([stated, { ...guessed, unit: 'to taste' }])).toBe(false);
  });

  it('follows the servings, and the source stays blank', () => {
    const [doubled] = scaleIngredients([guessed], 1, 2);
    expect(displayIngredientAmount(doubled, { system: 'metric' })).toBe('≈ 360 ml');
    expect(doubled.quantity).toBe(0);
  });

  it('goes onto a translation, which is saved without it', () => {
    const [hebrew] = withSourceAmounts([{ name: 'חלב', quantity: 0, unit: '' }], [guessed]);
    expect(hebrew).toMatchObject({ name: 'חלב', guess });
  });

  it('a broken guess shows as unknown', () => {
    const broken = { ...guessed, guess: { metric: { quantity: 0, unit: 'g' } } } as unknown as Ingredient;
    expect(displayIngredientAmount(broken, { system: 'metric' })).toBe('');
  });
});
