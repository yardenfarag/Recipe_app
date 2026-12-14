import { describe, expect, it } from 'vitest';

import { countChanges, diffIngredients, ingredientKey } from './remixDiff';

const ing = (name: string, quantity = 1, unit = 'cup') => ({ name, quantity, unit });

describe('diffIngredients', () => {
  it('marks same, changed, added and removed', () => {
    const changes = diffIngredients(
      [ing('Chicken breast', 500, 'g'), ing('Buttermilk'), ing('Honey', 2, 'tbsp')],
      [ing('Extra-firm tofu', 400, 'g'), ing('honey', 3, 'tbsp'), ing('Oat milk')],
    );
    expect(changes.map((change) => [change.kind, change.ingredient.name])).toEqual([
      ['added', 'Extra-firm tofu'],
      ['changed', 'honey'],
      ['added', 'Oat milk'],
      ['removed', 'Chicken breast'],
      ['removed', 'Buttermilk'],
    ]);
    expect(countChanges(changes)).toEqual({ same: 0, changed: 1, added: 2, removed: 2 });
  });

  it('ignores case, punctuation and spacing in names, and matches each original once', () => {
    const changes = diffIngredients([ing('Salt,'), ing('salt')], [ing(' salt '), ing('SALT'), ing('salt')]);
    expect(changes.map((change) => change.kind)).toEqual(['same', 'same', 'added']);
  });

  it('reads Hebrew names', () => {
    expect(ingredientKey('שמן זית, כתית')).toBe('שמן זית כתית');
    expect(diffIngredients([ing('חמאה')], [ing('חמאה')])[0].kind).toBe('same');
  });
});

describe('diffIngredients with headings', () => {
  it('compares an ingredient listed twice with the one under the same heading', () => {
    const oil = (part: string, quantity: number) => ({ ...ing('olive oil', quantity, 'tbsp'), part });
    const before = [oil('For the cabbage', 5), oil('For the chicken', 1)];
    // The take dropped the cabbage's oil: the chicken's is unchanged, not "5 → 1".
    expect(diffIngredients(before, [oil('For the chicken', 1)])).toEqual([
      { kind: 'same', ingredient: oil('For the chicken', 1) },
      { kind: 'removed', ingredient: before[0] },
    ]);
    // A take without headings still matches by name.
    expect(diffIngredients(before, [ing('olive oil', 5, 'tbsp')]).map((change) => change.kind)).toEqual(['same', 'removed']);
  });
});
