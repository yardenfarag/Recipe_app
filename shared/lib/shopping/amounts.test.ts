import { describe, expect, it } from 'vitest';

import { amountText } from './amounts';

const text = (...lines: [number | null, string | null][]) =>
  amountText(
    lines.map(([quantity, unit]) => ({ quantity, unit })),
    'en',
  );

describe('the amount of a line', () => {
  it('adds what can be added', () => {
    expect(text([2, null], [3, ''])).toBe('5');
    expect(text([2, 'cup'], [1, 'cups'])).toBe('3 cups');
    expect(text([200, 'g'], [1, 'kg'])).toBe('1.2 kg');
    expect(text([600, 'g'], [600, 'g'])).toBe('1.2 kg');
    expect(text([1, 'tbsp'], [1, 'tsp'])).toBe('1⅓ tbsp');
    expect(text([2, 'clove'], [3, 'cloves'])).toBe('5 cloves');
  });

  it('shows both when it can’t', () => {
    expect(text([2, null], [200, 'g'])).toBe('2 + 200 g');
    expect(text([1, 'cup'], [100, 'g'])).toBe('1 cup + 100 g');
    expect(text([1, 'can'], [2, 'bunch'], [1, 'can'])).toBe('2 cans + 2 bunches');
  });

  it('shows no number for words about use', () => {
    expect(text([2, 'to coat'])).toBeNull();
    expect(text([2 / 3, 'to taste'])).toBe('to taste');
    expect(text([null, 'to taste'], [null, null])).toBe('to taste');
    expect(text([null, 'to taste'], [1, 'tsp'])).toBe('1 tsp');
    expect(amountText([{ quantity: 1, unit: 'to taste' }], 'he')).toBe('לפי הטעם');
    expect(amountText([{ quantity: 1, unit: 'לפי הטעם' }], 'en')).toBe('to taste');
  });

  it('a unit without a number stays on a line of its own, and says nothing in a total', () => {
    expect(text([null, 'bunch'])).toBe('bunch');
    expect(text([null, 'bunch'], [null, null])).toBeNull();
    expect(text([null, null])).toBeNull();
  });
});
