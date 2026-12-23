import { describe, expect, it } from 'vitest';

import { piecesAfter, piecesLine, readPieces } from './pieces';

const names = { en: 'nuggets', he: 'נאגטס' };
const nuggets = { servings: 4, pieces: { min: 20, max: 25, names } };
const plain = (text: string | null) => text?.replace(/[\u2066\u2069]/g, '') ?? null;

describe('piecesLine', () => {
  it('shows the range in the app language and follows the servings', () => {
    expect(plain(piecesLine(nuggets, 4, 'en', '4 servings'))).toBe('4 servings · 20–25 nuggets');
    expect(plain(piecesLine(nuggets, 8, 'he-IL', '8 servings'))).toBe('8 servings · 40–50 נאגטס');
    expect(plain(piecesLine(nuggets, 2, 'en', '2 servings'))).toBe('2 servings · 10–13 nuggets');
  });

  it('shows one number when there is no range', () => {
    expect(piecesLine({ servings: 6, pieces: { min: 24, max: 24, names } }, 6, 'en', '6 servings')).toBe('6 servings · 24 nuggets');
  });

  it('shows only the pieces when a serving is one piece', () => {
    const cookies = { servings: 12, pieces: { min: 12, max: 12, names: { en: 'cookies', he: 'עוגיות' } } };
    expect(piecesLine(cookies, 12, 'he', '12 מנות')).toBe('12 עוגיות');
    expect(piecesLine(cookies, 6, 'en', '6 servings')).toBe('6 cookies');
    expect(piecesLine(cookies, 1, 'en', '1 serving')).toBeNull();
  });

  it('says nothing when nothing is known, or it comes down to one piece', () => {
    expect(piecesLine({ servings: 4, pieces: {} }, 4, 'en', '4 servings')).toBeNull();
    expect(piecesLine({ servings: 4 }, 4, 'en', '4 servings')).toBeNull();
    expect(piecesLine(nuggets, 4, 'ru', '4 servings')).toBeNull();
    expect(piecesLine({ servings: 8, pieces: { min: 10, max: 10, names } }, 1, 'en', '1 servings')).toBeNull();
  });

  it('reads only well-formed pieces', () => {
    expect(readPieces({ min: 20, max: 25, names })).toEqual({ min: 20, max: 25, names });
    expect(readPieces({ min: 25, max: 20, names })).toBeNull();
    expect(readPieces({ min: 3, max: 3, names: {} })).toBeNull();
  });
});

describe('piecesAfter', () => {
  const before = { ...nuggets, ingredients: [{ name: 'chicken', quantity: 500, unit: 'g' }] };
  const doubled = [{ name: 'chicken', quantity: 1000, unit: 'g' }];

  it('follows a remix for more people, and nothing else', () => {
    expect(piecesAfter(before, { servings: 8, ingredients: doubled })).toEqual({ min: 40, max: 50, names });
    expect(piecesAfter(before, { servings: 8, ingredients: before.ingredients })).toBe(before.pieces);
    expect(piecesAfter(before, { servings: 4, ingredients: doubled })).toBe(before.pieces);
    expect(piecesAfter({ ...before, pieces: null }, { servings: 8, ingredients: doubled })).toBeNull();
  });
});
